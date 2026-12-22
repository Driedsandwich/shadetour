# Dependencies

The runtime uses the JavaScript standard library and Node 22 built-ins for CLI file access. The core has no runtime package dependencies.

| Direct development package | Version | Licence | Use |
| --- | --- | --- | --- |
| TypeScript | 5.9.3 | Apache-2.0 | Strict typechecking |
| Vitest | 4.0.18 | MIT | Test runner |
| @types/node | 22.15.3 | MIT | Node API types |

The lockfile pins the development dependency tree. The bundled OpenStreetMap extract carries ODbL 1.0 attribution. See [data/ODbL-1.0.txt](data/ODbL-1.0.txt).
