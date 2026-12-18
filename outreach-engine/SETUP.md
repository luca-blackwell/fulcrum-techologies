# Setting up the outreach engine on your PC

About 30 minutes, once. You only type the commands shown in grey boxes. Everything runs on your Windows PC; nothing here costs money.

Before you start, sign in to Chrome (or your browser) as **luca@fulcrum.contact**, because the Google steps must be done with that account.

## 1. Install the tools (10 minutes)

1. **Python 3.12 or newer**: [python.org/downloads/windows](https://www.python.org/downloads/windows/). Run the installer and tick **"Add python.exe to PATH"** on the first screen.
2. **Git** (to download and update the code): [git-scm.com/download/win](https://git-scm.com/download/win). Click Next through the installer.
3. **Ollama** (runs the free local model): [ollama.com/download/windows](https://ollama.com/download/windows). It starts by itself when Windows starts.

## 2. Download the code

Open **PowerShell** (press the Windows key, type PowerShell, press Enter) and paste:

```
cd $HOME
git clone https://github.com/luca-blackwell/fulcrum-techologies.git
cd fulcrum-techologies\outreach-engine
```

If Git asks you to sign in to GitHub, a browser window opens: sign in and approve. Until the pull request is merged, also run `git checkout claude/project-thread-rovu9d`.

Later, to get updates I make: `cd $HOME\fulcrum-techologies; git pull`.

## 3. Download the model

Pick the line that matches your graphics card (Task Manager > Performance > GPU, "Dedicated GPU memory"):

| Your card | Paste this | Then set in config.toml |
| --- | --- | --- |
| 24 GB or more | `ollama pull qwen3.8:27b` | `name = "qwen3.8:27b"` (already set) |
| 16 GB | `ollama pull qwen3.8:27b` | Nothing; part of the model sits in normal memory, so it is slower but fine overnight |
| 8 to 12 GB, or none | `ollama pull gemma4:26b` | `name = "gemma4:26b"` |

The download is 15 to 20 GB, so let it run while you do step 4.

## 4. Give the engine access to your Gmail and Sheet (10 minutes)

These five links open Google Cloud with luca@fulcrum.contact. Because it is a Google Workspace account, the app stays private to you and never needs Google's review.

1. **Create a project**: [console.cloud.google.com/projectcreate](https://console.cloud.google.com/projectcreate). Name it `Fulcrum Outreach`, click Create, and make sure it is selected at the top of the page.
2. **Turn on Gmail**: [enable the Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) and click **Enable**.
3. **Turn on Sheets**: [enable the Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com) and click **Enable**.
4. **Name the app**: [Branding page](https://console.cloud.google.com/auth/branding). Click **Get started**. App name `Fulcrum Outreach`, support email luca@fulcrum.contact, Next. Audience: **Internal**, Next. Contact email luca@fulcrum.contact, Next. Tick the agreement, **Create**.
5. **Create the key file**: [Clients page](https://console.cloud.google.com/auth/clients). Click **Create client**. Application type **Desktop app**, name `Outreach PC`, **Create**. Click **Download JSON**.

Rename the downloaded file to `credentials.json` and move it into `fulcrum-techologies\outreach-engine\secrets\` (step 5 creates that folder; if it is not there yet, create it). Never share this file.

## 5. Install and sign in

In PowerShell, inside the `outreach-engine` folder:

```
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
.\.venv\Scripts\python.exe -m fulcrum_outreach auth
```

A browser tab opens: choose luca@fulcrum.contact and click **Allow**. You will now see a **Fulcrum** label group in Gmail's left sidebar.

## 6. Check the settings

Open `config.toml` in Notepad (`notepad config.toml`). Two things to look at:

- `name =` under `[model]`: the model you pulled in step 3.
- `us_email_mode`: how US leads are handled (see the note in the file). It stays `"undecided"` until you choose, and no first emails go to US leads until then.

## 7. Import your leads and test

```
.\.venv\Scripts\python.exe -m fulcrum_outreach import-leads
.\.venv\Scripts\python.exe -m fulcrum_outreach status
.\.venv\Scripts\python.exe -m fulcrum_outreach morning
```

`import-leads` copies the Leads tab into the database and links each email you already sent to its Gmail thread. `status` should show your leads and "Local model ... ready". `morning` runs one full cycle: any follow-up that is due appears in Gmail under **Fulcrum/To approve**.

## 8. Turn on the schedule

```
powershell -ExecutionPolicy Bypass -File scripts\install-tasks.ps1
```

So the PC can wake itself at 06:00: press Windows + R, type `control powercfg.cpl`, press Enter, then **Change plan settings > Change advanced power settings > Sleep > Allow wake timers > Enable**. Leave the PC asleep (not shut down) at night.

## Every day: how you approve

Open the label **Fulcrum/To approve** in Gmail. Each thread there has a draft at the bottom, written in the real conversation. Change the label on the conversation (on the phone: open it, then the three dots, then **Change labels**):

| You want to | Do this |
| --- | --- |
| Send it | Edit the draft if you like, then add the label **Fulcrum/Approved** |
| Get a new version | Write your note on the first line starting with `//` (for example `// shorter, mention their new depot`), then add **Fulcrum/Redo** |
| Drop it | Add **Fulcrum/Skip** (the lead is paused) |

Approved emails are sent at a random time in the recipient's morning. The label **Fulcrum/Switch channel** marks companies that did not reply within 14 days, and **Fulcrum/Needs you** marks a reply the system could not draft (usually because Ollama was off). A summary email arrives at 18:00.

## If something looks wrong

- `.\.venv\Scripts\python.exe -m fulcrum_outreach status` shows the counts and whether the model is running.
- The log is `data\outreach.log`. Send me the last lines and I will fix it.
- Nightly backups of the database are kept for 14 days in `data\backups`.
