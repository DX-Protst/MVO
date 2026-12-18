# Third-party notices

## FFmpeg and FFprobe

The Windows development and release builds of MVO bundle `ffmpeg.exe` and
`ffprobe.exe` from the **BtbN FFmpeg-Builds** project:

- Build: `ffmpeg-master-latest-win64-lgpl` (snapshot `N-130073-g2a475454f8-20261216`)
- Project: <https://github.com/BtbN/FFmpeg-Builds>
- FFmpeg: <https://ffmpeg.org/>
- License: GNU Lesser General Public License, version 3. The build configuration
  uses `--enable-version3` and disables GPL-only encoders such as x264 and x265.
- License text: `licenses/FFmpeg-LICENSE.txt`, bundled with the application resources.
- Corresponding source code: <https://github.com/FFmpeg/FFmpeg> and the FFmpeg-Builds
  build scripts linked from the BtbN project page.

FFmpeg is invoked only as a local sidecar to read technical metadata,
extract cached JPEG thumbnails, and — when the user starts AI analysis —
extract a few temporary JPEG frames and compress audio for the configured
model. FFmpeg does not change original media files.

FFmpeg binaries are platform-specific and are not checked into source control.
Builds for other platforms must supply their own FFmpeg and FFprobe binaries
and retain the corresponding license notices.

The optional macOS helper `scripts/fetch-macos-sidecars.sh` downloads static
builds from <https://ffmpeg.martin-riedl.de/>. Those builds include GPL
components such as x264 and x265; redistribution must follow GPLv3 and retain
the source and license information. The Windows binaries fetched by this
repository are the LGPLv3 build described above.

## UI UX Pro Max

The interface was designed with the UI UX Pro Max skill (MIT License):

- Project: <https://github.com/nextlevelbuilder/ui-ux-pro-max-skill>
- Pinned source commit: `b8120d26abb98dd435d8fdc47f780e44475b357b`
- Local development copy: `.agents/skills/ui-ux-pro-max/`

The skill is a design-time tool only. It is not included in the application
bundle or executed at runtime.

## JavaScript and Rust dependencies

Other third-party libraries are distributed under their respective open-source
licenses. See `pnpm-lock.yaml`, `src-tauri/Cargo.lock`, and each package's
license metadata for details. Notable runtime libraries include React,
Radix UI, TanStack Virtual, Lucide, Zustand, Tauri, rusqlite (SQLite),
chrono, notify, walkdir, blake3, uuid, clipboard-rs, kamadak-exif,
reqwest (with rustls), keyring, unicode-segmentation, and
@crabnebula/tauri-plugin-drag (drag-rs).
