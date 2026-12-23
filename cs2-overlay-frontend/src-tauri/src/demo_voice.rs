//! Optional local voice track. Failure must not prevent replay import.
use super::*;
use awpy::io::BitReader;
use awpy_proto::proto::{CDemoFullPacket, CDemoPacket, CsvcMsgVoiceData};
use base64::{engine::general_purpose::STANDARD, Engine};
use prost::Message;
use std::io::{BufReader, Read};

#[derive(Clone, Serialize, Deserialize)]
pub(super) struct Clip {
    tick: i32,
    speaker: String,
    data: String,
}

fn varint(reader: &mut impl Read) -> Option<u32> {
    let mut n = 0;
    for shift in (0..32).step_by(7) {
        let mut b = [0];
        reader.read_exact(&mut b).ok()?;
        n |= ((b[0] & 127) as u32) << shift;
        if b[0] < 128 {
            return Some(n);
        }
    }
    None
}

pub(super) fn extract(path: &Path, rounds: &mut [RoundReplay]) -> Option<()> {
    let mut reader = BufReader::new(std::fs::File::open(path).ok()?);
    reader.read_exact(&mut [0; 16]).ok()?;
    let mut buf = Vec::new();
    let mut budget = 40_000_000usize;
    loop {
        let cmd = varint(&mut reader)?;
        let tick = varint(&mut reader)? as i32;
        let size = varint(&mut reader)? as usize;
        if cmd == 0 {
            return Some(());
        }
        if size > 32 * 1024 * 1024 {
            return None;
        }
        buf.resize(size, 0);
        reader.read_exact(&mut buf).ok()?;
        if !matches!(cmd & !64, 7 | 13) {
            continue;
        }
        let Some(i) = round_index(rounds, tick) else {
            continue;
        };
        let raw;
        let body = if cmd & 64 != 0 {
            if snap::raw::decompress_len(&buf).ok()? > 32 * 1024 * 1024 {
                return None;
            }
            raw = snap::raw::Decoder::new().decompress_vec(&buf).ok()?;
            &raw[..]
        } else {
            &buf[..]
        };
        let packet = if cmd & !64 == 13 {
            CDemoFullPacket::decode(body).ok()?.packet
        } else {
            CDemoPacket::decode(body).ok()
        };
        let Some(data) = packet.and_then(|p| p.data) else {
            continue;
        };
        let mut bits = BitReader::new(&data);
        while bits.bits_remaining() > 8 {
            let Ok(kind) = bits.read_ubitvar() else { break };
            let Ok(size) = bits.read_uvarint32() else {
                break;
            };
            let len = size as usize;
            if len > bits.bits_remaining() / 8 {
                break;
            }
            if kind != 47 || len > 64 * 1024 {
                bits.skip_bits(len * 8).ok()?;
                continue;
            }
            let mut msg = vec![0; len];
            bits.read_bytes(&mut msg).ok()?;
            let Ok(v) = CsvcMsgVoiceData::decode(&msg[..]) else {
                continue;
            };
            let Some(audio) = v.audio else { continue };
            let Some(bytes) = audio.voice_data else {
                continue;
            };
            if bytes.is_empty() {
                continue;
            }
            if audio.format != Some(2) {
                continue;
            }
            let speaker = v
                .xuid
                .filter(|id| *id != 0)
                .map(|id| id.to_string())
                .unwrap_or_else(|| format!("slot {}", v.entity.unwrap_or(-1)));
            budget = budget.checked_sub(len + 128)?;
            let count = audio.num_packets.unwrap_or(1).clamp(1, 16) as usize;
            if count > 1 {
                let mut start = 0;
                for &size in audio.packet_offsets.iter().take(count) {
                    let end = start + size as usize;
                    if end <= start || end > bytes.len() {
                        break;
                    }
                    rounds[i].voice.push(Clip {
                        tick,
                        speaker: speaker.clone(),
                        data: STANDARD.encode(&bytes[start..end]),
                    });
                    start = end;
                }
            } else {
                rounds[i].voice.push(Clip {
                    tick,
                    speaker,
                    data: STANDARD.encode(bytes),
                });
            }
        }
    }
}
