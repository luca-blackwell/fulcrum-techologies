// "Don't count me": remembered in this browser only, see /js/tally.js.
import { asked, isOff, setOff } from '/js/tally.js';

const button = document.getElementById('off'), state = document.getElementById('state');
function show() {
  button.hidden = asked();
  button.textContent = isOff() ? 'Count me again' : "Don't count me";
  state.textContent = asked() ? "Your browser asks sites not to track you, so you aren't counted." : isOff() ? "You aren't counted in this browser." : '';
}
button.onclick = () => { setOff(!isOff()); show(); };
show();
