# How Sentinel's networks were trained

The site only loads the finished numbers (`public/sentinel/data/*.bin`). These scripts made them. They are working scripts, run once by hand in an empty folder, not part of the site.

Needs Python with numpy, scipy, jax, optax, h5py and requests, and Node 22. Everything runs on a normal processor: minutes for wind and radar, about half an hour for the others.

| Network | Data | Training |
|---|---|---|
| `wind.bin` | `node wind-data.mjs <1-3> 60000`: simulated fires on the demo's hills | `wind.py`, then `wind-check.py` |
| `radar.bin` | `node radar-data.mjs`: simulated echoes | `radar.py` |
| `face.bin` | `face-data.cjs`: drawn faces, with the site running locally | `face.py <rounds>` |
| `sky.bin`, `skyfire.bin` | `sky-maps.py`, `sky-events.py`, `sky-pictures.py`: real GOES-18 pictures from NOAA's public bucket | `sky.py <rounds>`, `sky-check.py` |

After any change to `fire.js`, train the wind network again. After any change to how faces are drawn, train the face network again and run `face-demo.cjs`.
