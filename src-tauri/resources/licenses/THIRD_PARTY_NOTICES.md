# Third-party notices

## FFmpeg and FFprobe

The Windows development and release builds of MVO bundle `ffmpeg.exe` and
`ffprobe.exe` from the **BtbN FFmpeg-Builds** project:

- Build: `ffmpeg-master-latest-win64-lgpl` (snapshot `N-130659-g2e805fa820-20261224`)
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

## Liquid Glass

The app includes selected and adapted components from
[bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass/tree/38ed8b9b2792e80cc6878230f395318a9c1d4d61).
The MIT license is included below and in `public/liquid-glass-LICENSE.txt`.

MIT License

Copyright (c) 2026 Bilal Abdullah Gürşen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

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
