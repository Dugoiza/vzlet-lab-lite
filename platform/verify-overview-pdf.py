"""Independent sheet and dimension checks for the PDFs emitted by Edge."""
import base64
import json
import math
import re
import sys

import fitz

MM = 25.4 / 72
REDUCTIONS = {1, 2, 2.5, 4, 5, 10, 15, 20, 25, 40, 50, 75, 100, 200, 400, 500, 800, 1000}
ENLARGEMENTS = {2, 2.5, 4, 5, 10, 20, 40, 50, 100}


def near_vector(left, right, tolerance=.22):
    return all(abs(a-b) < tolerance for a,b in zip(left,right))


def verify(message):
    with fitz.open(stream=base64.b64decode(message["pdf"], validate=True), filetype="pdf") as pdf:
        assert len(pdf) == 1, len(pdf)
        page = pdf[0]
        if message["format"] == "A3":
            width, height = 420, 297
        elif message.get("orientation", "portrait") == "landscape":
            width, height = 297, 210
        else:
            width, height = 210, 297
        formal = message.get("formal", True)
        assert page.rotation == 0
        assert near_vector([v*MM for v in page.mediabox], [0,0,width,height])
        assert near_vector([v*MM for v in page.cropbox], [0,0,width,height])
        text = page.get_text()
        assert message["revision"] in text
        compact = re.sub(r"\s+", "", text).replace(",", ".")
        spans = [span for block in page.get_text("dict")["blocks"] if block["type"] == 0
                 for line in block["lines"] for span in line["spans"] if span["text"].strip()]
        numbers = {span["text"].strip().replace(",", ".") for span in spans}
        for axis, dimension in message["size"].items():
            printed = f"{dimension:.3f}".rstrip("0").rstrip(".")
            assert printed in numbers, (axis, printed)
        scale_text = message["scaleText"].replace(",", ".")
        assert scale_text in compact
        n,d = map(float, scale_text.split(":"))
        assert (n == 1 and d in REDUCTIONS) or (d == 1 and n in ENLARGEMENTS), scale_text
        assert abs(d/n-message["ratio"]) < 1e-9
        if formal:
            # Field 6 is 18 mm wide and sits 20–35 mm below the stamp top.
            stamp_value = fitz.Rect((width-23)/MM, (height-40.2)/MM, (width-5)/MM, (height-24.8)/MM)
            assert scale_text in re.sub(r"\s+","",page.get_text(clip=stamp_value)).replace(",", ".")
        else:
            assert "Учебныйобзор" in compact and ("Масштаб"+scale_text) in compact
        assert min(span["size"] for span in spans) >= 8.8
        assert any("GOST" in span["font"].upper() for span in spans), [s["font"] for s in spans]
        for span in spans:
            x0, y0, x1, y1 = span["bbox"]
            assert 12 < x0 <= x1 < page.rect.width - 12, (span["text"], span["bbox"])
            assert 12 < y0 <= y1 < page.rect.height, (span["text"], span["bbox"])
        ruler_labels = [span for span in spans if "контроль печати" in span["text"]]
        assert len(ruler_labels) == 1
        ruler_x, ruler_y = [value*MM for value in ruler_labels[0]["origin"]]
        bars, segments, outlines = [], [], []
        for path in page.get_drawings():
            for item in path["items"]:
                if item[0] == "re" and path.get("type") != "f":
                    outlines.append([v*MM for v in item[1]])
                if item[0] != "l":
                    continue
                _, a, b = item
                length = math.hypot(a.x - b.x, a.y - b.y) * MM
                if abs(a.y*MM-(ruler_y-1)) < .22 and abs(a.y-b.y) < .04 and abs(length-100) < .13 and \
                   abs(max(a.x,b.x)*MM-(ruler_x-4)) < .22:
                    bars.append(length)
                segments.append(([v*MM for v in [a.x,a.y,b.x,b.y]], length))
        assert any(near_vector(rect, [20,5,width-5,height-5]) for rect in outlines), "frame"
        assert formal == any(near_vector(rect, [width-190,height-60,width-5,height-5]) for rect in outlines), "Form 1 bounds"
        for axis, target in message["dimensionLines"].items():
            expected_length = message["size"][axis] / message["ratio"]
            assert any(near_vector(endpoints, target) and abs(length-expected_length)<.22
                       for endpoints,length in segments), ("printed dimension", axis, target)
        assert len(bars) == 1, bars
        return {"rulerMm":round(bars[0],5), "minimumTextPt":round(min(s["size"] for s in spans),3)}


for raw in sys.stdin:
    message = json.loads(raw)
    try:
        print(json.dumps({"index":message["index"],"ok":True,**verify(message)}), flush=True)
    except Exception as error:
        print(json.dumps({"index":message["index"],"ok":False,"detail":repr(error)}), flush=True)
