"""Which printed questions one answer pause covers.

Most exercises give one answer pause per question, and the data keeps one
question per pause. A few do not: the page prints "You now have 15 seconds to
answer Questions 1 and 2." and the recording pauses once for both, so one data
question covers several printed ones. The 讲评 page then has to say which
printed questions it is playing, or the numbers on screen do not match the
numbers on the student's page.

The instruction line is printed on the transcript page and read by the
narrator, so it is in the segment's own text and can be parsed on import.
"""
import re

GROUP = re.compile(r"questions\s*(\d+)\s*(?:and|to|&|-|–)\s*(\d+)", re.I)

# An exercise that is one long listening passage with a single answer pause at
# the end: the transcript page prints "You now have 30 seconds to write your
# answers." without numbers, and the question numbers are only on the student's
# page, which this project does not have. Those need to be given by hand; a new
# one goes here.
WHOLE_EXERCISE = {
    "leap-5a-ch6-practice-1": [1, 2, 3, 4, 5, 6],
}


def covers_from_instruction(text):
    """[1, 2] for "answer Questions 1 and 2", [1, 2, 3] for "Questions 1 to 3".

    None when the line names no range of questions -- a single "Question 4:"
    stem is not a group, and those exercises keep the plain numbering.
    """
    m = GROUP.search(text or "")
    if not m:
        return None
    first, last = int(m.group(1)), int(m.group(2))
    if not 0 < first <= last:
        return None
    return list(range(first, last + 1))


def covers_for_question(content_id, texts, question_count):
    """The printed questions a data question covers, or None when it is one."""
    for text in texts:
        found = covers_from_instruction(text)
        if found:
            return found
    if question_count == 1 and content_id in WHOLE_EXERCISE:
        return list(WHOLE_EXERCISE[content_id])
    return None


def question_texts(question):
    """Every line of a data question as plain text."""
    return [" ".join(w["w"] for w in ln["words"] if w.get("w"))
            for ln in question.get("lines", [])]
