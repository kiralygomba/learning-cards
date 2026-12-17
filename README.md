# Learning-cards
A webpage for my expandible learning cards app.

## Kártyakövető (`tracker/`)
Egyszerű bridzs kártya- és eloszláskövető egy leosztáshoz: `tracker/index.html` (sima HTML/CSS/JS, telepítés nélkül, fájlként megnyitva is működik).

- **Valószínű eloszlás:** a Bal, Szemben és Jobb ülőnek színenként megadható a valószínű lapszám (egy szám, vagy két koppintással tartomány, pl. „5+”).
- **Hívta:** kiválasztod az ülést, majd a pakliból a lapot. Ütés közben automatikusan a következő játékos jön, ütés végén (ha az adu be van állítva) az ütést vivő.
- **Nála van:** lap odarakása valakihez, akinél majdnem biztosan ott van (a saját ülésednél ezzel adod meg a saját lapjaidat).
- Felismeri, ha valaki nem követett színt, és ebből, a becslésekből meg a kihívott lapokból számolja, kinek színenként hány lap maradhatott.
- Visszavonás (gomb, `Backspace`, `Ctrl+Z`); az állapot a böngészőben megmarad.
- A logika (`engine.js`) tesztjei: `node tracker/tests/engine.test.js`

## License

The source code of this website is licensed under the [MIT License](LICENSE).

The content of the learning cards (texts, explanations) is licensed under the **Creative Commons Attribution 4.0 International (CC BY 4.0)** license. 
You are free to share and adapt the content, provided you give appropriate credit to the authors ("Jánoki Imre and Uhrin Ákos), provide a link to the license, and indicate if changes were made.

For more information about the license, visit: [https://creativecommons.org/licenses/by/4.0/](https://creativecommons.org/licenses/by/4.0/)
