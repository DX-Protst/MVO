Selected sources from [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass/tree/38ed8b9b2792e80cc6878230f395318a9c1d4d61/src/components/liquid-glass).
[MIT license](../../../public/liquid-glass-LICENSE.txt) included with the app.

MVO uses the shared WebGL2 renderer and GlassLens for segmented controls, and
stepSpring for press feedback, the project chooser and zoom. GlassLens accepts
aria-pressed buttons in addition to tabs and radios. It also skips the lens when the system requests
reduced transparency or forced colours. The highlight styles live
in styles.css so the rest of the upstream component library is unnecessary.
The home scene has its own shader that samples the original local panorama.
