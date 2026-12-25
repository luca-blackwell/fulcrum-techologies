# How Sentinel's networks were trained

The site only loads the finished numbers (`public/sentinel/data/*.bin`). These scripts made them. They are working scripts, run once by hand in an empty folder, not part of the site.

Needs Python with numpy, scipy, jax, optax, h5py and requests, and Node 22. Everything runs on a normal processor: minutes for wind and radar, about half an hour for the others.

| Network | Data | Training |
|---|---|---|
| `wind.bin` | `node wind-data.mjs <1-3> 60000`: simulated fires on the demo's hills | `wind.py`, then `wind-check.py` |
| `radar.bin` | `node radar-data.mjs`: simulated echoes | `radar.py` |
| `sky.bin`, `skyfire.bin` | `sky-maps.py`, `sky-events.py`, `sky-pictures.py`: real GOES-18 pictures from NOAA's public bucket | `sky.py <rounds>`, `sky-check.py` |

After any change to `fire.js`, train the wind network again.

## The three big networks

These need PyTorch, OpenCV, pyarrow and mcos-decoder, and one to one and a half hours each on four processor cores. Each `train.py` saves as it goes and continues after a stop.

| Network | Data | Training | Shown in the demo |
|---|---|---|---|
| `eye.bin` | `drone/data.py`: real thermal video, CC0 | `drone/train.py` | `drone/clip.py` |
| `smoke.bin` | `smoke/data.py`: watchtower pictures, Apache 2.0 | `smoke/train.py`, starting from the drone network | `smoke/series.py` |
| `who.bin` | `face/data.py`: people who don't exist, CC BY 4.0 | `face/train.py` | `face/people.py` |

`engine/save.py` turns the weights into the file the browser loads, `engine/eye.c` is the WebAssembly that multiplies them (`engine/build.sh`), and `public/sentinel/js/eye.js` puts the layers together. Clips, sites and people used for testing are never used for training. If a network changes, check what Sophie says about it.
