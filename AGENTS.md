# Publishing CS Tracker

When the owner requests publication, release the full current local application from this working tree, including new source files and assets. Preserve existing published features. Never reconstruct the release by selecting individual features from a different branch.

Before publishing, compare the release commit against the local snapshot and the latest public tag. Check the first-run setup, sliding sidebar, Player HQ, player search, Demo Studio and DM tools. Exclude credentials, local accounts, user data and unrelated files. Run the tests, build the signed Windows installer and verify the public updater manifest and installer against the release commit. Keep the local project and GitHub main in sync.
