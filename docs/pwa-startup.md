# PWA startup screen

The initial HTML and account-loading screen share the VLearn startup design: cream background, existing orange logo, green typography, soft glow, and an indeterminate loading bar. It has no minimum display time, external image dependency, or artificial progress percentage. Reduced-motion settings replace animation with a static indicator. Short screens use a compact layout.

`StartupSplash` supplies the React loading screen; `index.html` includes the matching initial markup and styles so it appears before the JavaScript bundle finishes loading. Keep their markup synchronized when changing the design.

The manifest now has 192px and 512px PNG icons, a separate maskable icon, and a matching background/theme color. iOS uses a 180px Apple touch icon. The browser/operating system controls the native installed-app launch splash; the full branded composition is the in-app startup screen.

PNG assets are rendered from the existing SVG logo. The service-worker shell cache version was advanced to distribute the new shell and cache the icons. Installed devices may need to refresh or reinstall to update operating-system-cached icons.
