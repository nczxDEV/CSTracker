use super::*;
use std::{
    fs,
    io::{Read, Write},
    path::PathBuf,
    time::Duration,
};
use tauri_plugin_opener::OpenerExt;

fn matches(name: &str, id: &str) -> bool {
    let name = name.to_ascii_lowercase();
    let Some(tail) = name.strip_prefix(id) else {
        return false;
    };
    let Some(rest) = tail
        .strip_suffix(".dem.gz")
        .or_else(|| tail.strip_suffix(".dem"))
    else {
        return false;
    };
    rest.is_empty()
        || rest.strip_prefix('-').is_some_and(|s| {
            s.split('-')
                .all(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
        })
}
fn candidate(dir: &Path, id: &str) -> Option<PathBuf> {
    let mut files = fs::read_dir(dir)
        .ok()?
        .flatten()
        .filter(|e| {
            e.file_type().is_ok_and(|t| t.is_file())
                && matches(&e.file_name().to_string_lossy(), id)
        })
        .map(|e| e.path());
    let first = files.next()?;
    files.next().is_none().then_some(first)
}
async fn download(id: &str, path: &Path) -> Option<()> {
    let token = std::env::var("FACEIT_DOWNLOAD_TOKEN").ok()?;
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(180))
        .build()
        .ok()?;
    let meta = client
        .get(format!("http://127.0.0.1:3000/players/faceit-demo/{id}"))
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .ok()?
        .json::<serde_json::Value>()
        .await
        .ok()?;
    let url = reqwest::Url::parse(meta["resource"].as_str()?).ok()?;
    if url.scheme() != "https"
        || url.host_str() != Some("demos.faceit.com")
        || !matches(url.path().rsplit('/').next()?, id)
    {
        return None;
    }
    let json = client
        .post("https://open.faceit.com/download/v2/demos/download")
        .bearer_auth(token)
        .timeout(Duration::from_secs(15))
        .json(&serde_json::json!({"resource_url":url.as_str()}))
        .send()
        .await
        .ok()?
        .json::<serde_json::Value>()
        .await
        .ok()?;
    let signed = reqwest::Url::parse(json["payload"]["download_url"].as_str()?).ok()?;
    if signed.scheme() != "https" || !signed.host_str()?.ends_with(".faceit.com") {
        return None;
    }
    let mut response = client.get(signed).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    let mut file = fs::File::create(path).ok()?;
    let mut total = 0;
    while let Some(chunk) = response.chunk().await.ok()? {
        total += chunk.len();
        if total > 1_500_000_000 {
            return None;
        }
        file.write_all(&chunk).ok()?;
    }
    (total > 16).then_some(())
}
#[tauri::command]
pub async fn fetch_match_demo(app: AppHandle, match_id: String) -> Result<DemoSummary, String> {
    let id = match_id.to_ascii_lowercase();
    if id.len() != 38
        || !id.starts_with("1-")
        || !id.bytes().enumerate().all(|(i, b)| {
            if matches!(i, 1 | 10 | 15 | 20 | 25) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
    {
        return Err("Invalid FACEIT match ID.".into());
    }
    let dir = app
        .path()
        .download_dir()
        .map_err(|_| "Downloads folder unavailable.")?;
    let temp = tempfile::tempdir().map_err(|_| "Temporary storage unavailable.")?;
    let raw = temp.path().join("download");
    let mut file = candidate(&dir, &id);
    if file.is_none() {
        if download(&id, &raw).await.is_some() {
            file = Some(raw);
        } else {
            app.opener()
                .open_url(
                    format!("https://www.faceit.com/en/cs2/room/{id}"),
                    None::<&str>,
                )
                .map_err(|_| "Could not open FACEIT.")?;
            let _ = app.emit("hq-demo-browser", &id);
        }
    }
    let worker = move || -> Result<DemoSummary, String> {
        let mut last = None;
        for _ in 0..120 {
            if file.is_some() {
                break;
            }
            if let Some(p) = candidate(&dir, &id) {
                let len = fs::metadata(&p).map(|m| m.len()).unwrap_or_default();
                if len > 16 && last == Some(len) {
                    file = Some(p);
                    break;
                }
                last = Some(len);
            }
            std::thread::sleep(Duration::from_secs(1));
        }
        let source=file.ok_or("No unique matching .dem or .dem.gz found in Downloads. Import manually in Demo Studio.")?;
        let state = app.state::<DemoAnalyzerState>();
        if state.1.swap(true, Ordering::AcqRel) {
            return Err("Another demo is loading.".into());
        }
        let _guard = ImportGuard(&state.1);
        let _ = app.emit("hq-demo-parsing", &id);
        let root = library::root(&app)?;
        if let Some(cached) = library::find_cached(&root, &source)? {
            return Ok(cached.summary);
        }
        let path = temp.path().join(format!("{id}.dem"));
        unpack(&source, &path)?;
        let mut demo = parse_demo_with_progress(&path, |_| {})?;
        library::save(&root, &source, &mut demo)?;
        Ok(demo.summary)
    };
    tauri::async_runtime::spawn_blocking(worker)
        .await
        .map_err(|_| "Demo worker stopped.".to_string())?
}
fn unpack(source: &Path, path: &Path) -> Result<(), String> {
    let mut input =
        std::io::BufReader::new(fs::File::open(source).map_err(|_| "Cannot read download.")?);
    let mut magic = [0; 2];
    input
        .read_exact(&mut magic)
        .map_err(|_| "Incomplete demo.")?;
    std::io::Seek::rewind(&mut input).map_err(|_| "Cannot read demo.")?;
    let reader: Box<dyn Read> = if magic == [31, 139] {
        Box::new(flate2::read::GzDecoder::new(input))
    } else {
        Box::new(input)
    };
    let mut output = fs::File::create(&path).map_err(|_| "Cannot create demo.")?;
    let n = std::io::copy(&mut reader.take(2_000_000_001), &mut output)
        .map_err(|_| "Incomplete download or insufficient disk space.")?;
    drop(output);
    if n > 2_000_000_000 {
        return Err("Demo exceeds 2 GB.".into());
    }
    Ok(())
}
#[test]
fn detect_and_unpack() {
    let temp = tempfile::tempdir().unwrap();
    let dir = temp.path();
    let source = dir.join("1-abc-1-1.dem.gz");
    let path = dir.join("test.dem");
    let mut w = flate2::write::GzEncoder::new(
        fs::File::create(&source).unwrap(),
        flate2::Compression::fast(),
    );
    w.write_all(b"PBDEMS2 demo").unwrap();
    w.finish().unwrap();
    assert_eq!(candidate(dir, "1-abc"), Some(source.clone()));
    unpack(&source, &path).unwrap();
    assert_eq!(fs::read(path).unwrap(), b"PBDEMS2 demo");
    fs::write(dir.join("1-abc-2-1.dem"), b"second").unwrap();
    assert!(candidate(dir, "1-abc").is_none());
}
#[test]
fn match_filename() {
    assert!(matches("1-abc-1-1.dem.gz", "1-abc"));
    assert!(!matches("1-abcd-1-1.dem.gz", "1-abc"));
    assert!(!matches("1-abc.dem.crdownload", "1-abc"));
}
