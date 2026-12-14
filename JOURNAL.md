# Development journal

The game uses JavaScript for the board and PHP/MySQL for accounts and saved games. PHP validates the moves before saving a completed puzzle. Difficulty changes after three completed games; ending an unfinished game does not change it.

Reset originally failed after finishing a puzzle. It now starts a new game with the same board and keeps the previous result.

Codd rejected one Apache setting and served the modules as plain text. I removed the setting and added the JavaScript MIME type.