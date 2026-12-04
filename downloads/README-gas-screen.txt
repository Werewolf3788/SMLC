SMLC LIVE GAS PRICE SCREEN
==========================

What's in here
  gas-screen.html   the live gas price board
  smlc-stations.js  the list of stations it shows (keep it in the same folder)

Prices are read live from Support My Local Community, so this copy updates by
itself whenever someone posts a new price. It needs an internet connection; if
the connection drops it keeps showing the last prices it got.

On a website
  Upload both files to the same folder, then put this where the board should go:
  <iframe src="gas-screen.html" style="width:100%;aspect-ratio:2/1;border:0;"></iframe>
  (Or skip the upload and use the ready-made code on
   https://werewolf3788.github.io/SMLC/admin/embed.html)

On a digital sign / TV
  Open gas-screen.html in the sign's browser and make it full screen.

Options (add to the end of the address)
  ?town=flora      only one town: flora, louisville, clay-city, xenia
  ?seconds=8       seconds each station stays up (default 6)
  ?brand=0         hide the S & K Ventures bars
  Combine with &:  gas-screen.html?town=flora&seconds=10
