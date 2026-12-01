# Message Actions

Choose, per message button, whether it is **shown** on the message, tucked into the **☰ menu**, or **hidden**. SillyTavern's "…" button becomes the ☰ menu button. It opens as a small pop-over on wide screens and as a two-column sheet from the bottom on phones.

- Buttons are never moved or rebuilt. Hidden buttons stay where they are, and the menu clicks the real button, so SillyTavern's and other extensions' handlers keep working.
- Buttons that other extensions add are picked up as messages render. **Rescan chat** looks again, and new buttons start in the menu.
- **Reset** puts SillyTavern's own buttons back to their defaults and every other button into the menu.
- Works with any theme. Colours follow Yggdrasil's when it is on, and the Gilded (parchment) style gives the menu its gilded frame.

Settings live in `extension_settings.messageActions`. This was part of Yggdrasil up to 3.7. On first run, it copies Yggdrasil's saved choices (`extension_settings.yggdrasil.actions`).
