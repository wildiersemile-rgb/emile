"""Turn the quiz text files and the exam planning into one study pack for the app.

Run it from the project folder: python scripts/build_pack.py
It reads quizzes/dse.txt, ml.txt, cf.txt and quizzes/planning.json, and writes
quizzes/EMILE-study-pack.json. Those files stay on this computer.
"""

import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent / "quizzes"


def read_quiz(path, unit):
    chapters, question = [], None

    def finish():
        if not question:
            return
        right, wrong = question.pop("right"), question.pop("wrong")
        where = f"{path.name}: {question['question']}"
        if len(right) != 1 or len(wrong) != 3 or not question["explanation"]:
            sys.exit(f"Needs 1 right answer, 3 wrong answers and an explanation.\n  {where}")
        if len({option.lower() for option in right + wrong}) != 4:
            sys.exit(f"Two answers are the same.\n  {where}")
        question["options"], question["answer"] = right + wrong, right[0]
        chapters[-1]["questions"].append(question)

    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        mark, text = line.split(" ", 1)
        if mark == "==":
            finish()
            question = None
            chapters.append({"name": text, "questions": []})
        elif mark == "Q":
            finish()
            text, slide = text.rsplit(" | ", 1)
            number = len(chapters)
            if slide.startswith("L"):
                number, slide = slide[1:].split(":")
            question = {"question": text, "explanation": "", "right": [], "wrong": [],
                        "source": f"{unit} {number}, slide {int(slide)}"}
        elif mark in "+-":
            question["right" if mark == "+" else "wrong"].append(text)
        elif mark == "!":
            question["explanation"] = text
        else:
            sys.exit(f"{path.name}: cannot read this line: {line}")
    finish()
    return chapters


def main():
    pack = json.loads((HERE / "planning.json").read_text(encoding="utf-8"))
    pack = {"format": "emile-pack", **pack}
    for course in pack["courses"]:
        quiz = course.pop("quiz", None)
        if quiz:
            course["chapters"] = read_quiz(HERE / quiz["file"], quiz["unit"])
            count = sum(len(c["questions"]) for c in course["chapters"])
            print(f"{course['name']}: {len(course['chapters'])} chapters, {count} questions")
    target = HERE / "EMILE-study-pack.json"
    target.write_text(json.dumps(pack, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Wrote {target.name}, {target.stat().st_size // 1024} KB, {len(pack['plan'])} planning entries")


if __name__ == "__main__":
    main()
