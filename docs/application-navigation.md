# Application Navigation

Routing is implemented with `react-router-dom` (`BrowserRouter`) in `src/app/App.tsx`.

| Route | Component | Description |
|-------|-----------|-------------|
| `/` | `HomePage` | Personalized studio home, instrument previews, honest empty progress |
| `/play` | `PlayHubPage` | Instrument selection & capabilities overview |
| `/play/:id` | `InstrumentPlayPage` | Live performance (`single`, `harp`, `harmonium`, `custom`) |
| `/create` | `InstrumentPlayPage` | Custom Studio spatial string creation workspace |
| `/riyaz` | `RiyazHubPage` | Practice library hub with search, filters, and Add Music |
| `/riyaz/:id` | `RiyazSessionPage` | Active Riyaz Studio session with timeline & synced instrument |
| `/library` | `LibraryPage` | Local music arrangements & saved custom instruments CRUD |
| `/progress` | `ProgressPage` | Honest practice analytics (passive listening excluded) |
| `/settings` | `SettingsPage` | Global studio preferences & local data controls |
| `*` | `NotFoundPage` | Graceful 404 fallback |

## Layout & Lifecycle

- **Desktop (`md+`):** Collapsible sidebar (`AppShell.tsx`). Performance (`/play/:id`, `/create`) and active Riyaz (`/riyaz/:id`) routes start collapsed for maximum workspace area.
- **Mobile (`<md`):** Compact bottom navigation (`Home`, `Play`, `Riyaz`, `Library`, `More` sheet containing `Create`, `Progress`, `Settings`).
- **Resource Cleanup:** Unmounting any instrument or Riyaz route disposes its audio engine, animation loop, camera tracks (if active), and microphone stream (if active).
- **Shortcut Isolation:** Keyboard listeners are mounted only inside the active workspace and always ignore `input`, `textarea`, `select`, and editable elements.
