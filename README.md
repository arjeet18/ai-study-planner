# AI Study Planner

An AI-assisted Python command-line planner plus a private, browser-based study dashboard. The web app helps you organize sessions, check off tasks, keep notes, and track progress. It works without an account or API key; its data stays in your browser.

## Web app

Open the live planner at [arjeet18.github.io/ai-study-planner](https://arjeet18.github.io/ai-study-planner/) after the GitHub Pages deployment finishes. You can also run it locally by opening `site/index.html`.

The site creates a balanced day-by-day sequence from your subject, exam date, available time, and optional topic list. It includes task progress, session notes, a focus timer, schedule carry-over, progress summaries, and JSON import/export. The progress-aware Smart Coach recommends a next step and can start a 15-minute focus sprint. You can also turn session notes into quick cloze flashcards for active recall. Your plan is stored in this browser's local storage. Use the export button to keep a portable backup or move a plan between browsers.

The Smart Coach and note flashcards use lightweight rules in the browser; they do not call an AI service or send study data to a server. The static site does not ask for an API key.

## Install the web app

Open the planner in a supported browser and select **Install app** in the header. If that option is not offered, use the browser menu and choose **Install app** or **Add to Home Screen**. On desktop browsers, the app opens in its own window; after the first online visit, the study planner can also load offline. Your plan and notes remain in browser storage.

## Command-line planner

The Python CLI uses Claude to generate a detailed plan and quiz you on a topic. Claude API keys should stay on a trusted backend or local machine; they are never embedded in the public website.

### Requirements

- Python 3.10 or newer
- An Anthropic API key for plan generation and quizzes

### Setup

Clone the repository and enter its folder:

```sh
git clone https://github.com/arjeet18/ai-study-planner.git
cd ai-study-planner
```

Create and activate a virtual environment.

macOS or Linux:

```sh
python3 -m venv .venv
source .venv/bin/activate
```

Windows PowerShell:

```powershell
py -m venv .venv
.venv\Scripts\Activate.ps1
```

Install the dependency:

```sh
python -m pip install -r requirements.txt
```

Set your API key for the current terminal session.

macOS or Linux:

```sh
export ANTHROPIC_API_KEY="your-key-here"
```

Windows PowerShell:

```powershell
$env:ANTHROPIC_API_KEY = "your-key-here"
```

The key is read from the environment and is not saved in your study plan.

### Usage

Create a plan:

```sh
python study_planner.py create "Linear Algebra" 2027-03-15 --hours 1.5
```

View today's session or the complete plan:

```sh
python study_planner.py today
python study_planner.py plan
```

Take a quiz on the best topic for today, or choose a topic:

```sh
python study_planner.py quiz
python study_planner.py quiz --topic "Eigenvalues"
```

Log a missed session:

```sh
python study_planner.py missed
```

Plans are saved to `study_plan.json` in the current folder. Choose another location with `--plan-file`.

## Deployment

The static web app is published with GitHub Pages by the workflow in `.github/workflows/pages.yml`. In repository Settings → Pages, set the build and deployment source to **GitHub Actions** if it is not already enabled. Each push to `main` that changes `site/**` triggers a deployment.

## Privacy

Web plans and notes stay in browser storage on the current device. Export a JSON backup before clearing site data or switching browsers. For Claude-powered generation and quizzes, use the Python CLI on a trusted machine.
