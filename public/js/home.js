// One more in today's total of visits. A blocker may refuse the file.
import('/js/tally.js').then((t) => t.opened('home', '/')).catch(() => {});
