# Dependencies

The browser uses built-in Web Workers, SVG, and the JavaScript internationalisation API. The CLI uses Node 22 built-ins for file access. The production site and CLI have zero runtime package dependencies.

| Direct development package | Version | Licence | Use |
| --- | --- | --- | --- |
| TypeScript | 5.9.3 | Apache-2.0 | Strict typechecking |
| Vitest | 4.1.12 | MIT | Unit test runner |
| Vite | 7.3.8 | MIT | Browser development server and production bundle |
| Playwright Test | 1.66.1 | Apache-2.0 | Smoke tests and slider measurements against the built site |
| @types/node | 22.15.3 | MIT | Node API types |

The bundled OpenStreetMap extract carries ODbL 1.0 attribution. See [data/ODbL-1.0.txt](data/ODbL-1.0.txt).

Playwright installs a matching Chromium headless shell for browser verification. The worker script, map, corner names, and Open Database License text ship with the site. The lockfile pins the development dependency tree.
