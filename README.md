# AI Study Planner

A command-line study planner that uses the Claude API to create a day-by-day schedule, quiz you, and keep missed work visible when you reschedule.

## Features

- Build a practical plan from a subject, exam date, and daily study time
- Show today's session or the full plan
- Take a short quiz about today's or a chosen topic and get feedback
- Move missed work into the next session while keeping it in the schedule
- Use plan viewing and missed-session commands without an API key

## Requirements

- Python 3.10 or newer
- An Anthropic API key for plan generation and quizzes

## Setup

Clone the repository and enter its folder:

    git clone https://github.com/arjeet18/ai-study-planner.git
    cd ai-study-planner

Create and activate a virtual environment.

On macOS or Linux:

    python3 -m venv .venv
    source .venv/bin/activate

On Windows PowerShell:

    py -m venv .venv
    .venv\Scripts\Activate.ps1

Install the dependency:

    python -m pip install -r requirements.txt

Set your API key for the current terminal session.

On macOS or Linux:

    export ANTHROPIC_API_KEY="your-key-here"

On Windows PowerShell:

    $env:ANTHROPIC_API_KEY = "your-key-here"

The key is read from the environment and is not saved in your study plan.

## Usage

Create a plan:

    python study_planner.py create "Linear Algebra" 2027-03-15 --hours 1.5

View today's session or the complete plan:

    python study_planner.py today
    python study_planner.py plan

Take a quiz on the best topic for today, or choose a topic:

    python study_planner.py quiz
    python study_planner.py quiz --topic "Eigenvalues"

Log a missed session:

    python study_planner.py missed

Plans are saved to study_plan.json in the current folder. Choose another location by passing --plan-file before the command:

    python study_planner.py --plan-file school/math.json create "Linear Algebra" 2027-03-15

The model defaults to claude-sonnet-5-6. Set ANTHROPIC_MODEL to use another model available to your API account.
