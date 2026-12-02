"""Exercise original Join batch, upload, read and retry endpoints on a fresh local draft."""
import io
import json
import os
import time
import uuid
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urlencode

from docx import Document
from openpyxl import Workbook
from pptx import Presentation
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

origin = "http://127.0.0.1:" + str(int(os.environ.get("PORT", "8884")))
source = "The fictional cloud garden collects rainwater."
state = Path(__file__).resolve().parents[2] / ".artifacts" / "standalone"
headers = {"x-reader-key": (state / "reader").read_text().strip()}


def call(path, method="GET", data=None):
    body = data if isinstance(data, bytes) else json.dumps(data).encode() if data is not None else None
    req = Request(origin + "/join/api/draft" + path, data=body, method=method,
                  headers={**headers, "content-type": "application/octet-stream" if isinstance(data, bytes) else "application/json",
                           "x-operation-id": str(uuid.uuid4())})
    with urlopen(req, timeout=30) as response:
        return json.load(response)


def saved(save):
    buffer = io.BytesIO()
    save(buffer)
    return buffer.getvalue()


def pdf(visible):
    writer = PdfWriter()
    page = writer.add_blank_page(width=360, height=360)
    if visible:
        font = DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"),
                                 NameObject("/BaseFont"): NameObject("/Helvetica")})
        page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})})
        stream = DecodedStreamObject()
        stream.set_data(("BT /F1 12 Tf 20 180 Td (" + source + ") Tj ET").encode())
        page[NameObject("/Contents")] = writer._add_object(stream)
    return saved(writer.write)


word = Document()
word.add_paragraph(source)
slides = Presentation()
slides.slides.add_slide(slides.slide_layouts[0]).shapes.title.text = source
book = Workbook()
book.active["A1"] = source
large = Document()
large.add_paragraph("X" * 200001)
files = {"fixture.pdf": pdf(True), "fixture.docx": saved(word.save), "fixture.pptx": saved(slides.save),
         "fixture.xlsx": saved(book.save), "blank.pdf": pdf(False), "large.docx": saved(large.save)}
draft = call("", "POST", {"name": "Fictional Document Reader", "lang": "en"})
base = "/" + draft["id"]
headers["x-join-token"] = draft["token"]
batch = call(base + "/batch", "POST", {"files": [{"clientId": str(uuid.uuid4()), "path": name, "size": len(content),
                                                   "type": "application/octet-stream"} for name, content in files.items()]})
for item in batch["files"]:
    query = urlencode({"batchId": batch["batchId"], "uploadId": item["uploadId"], "path": item["path"]})
    call(base + "/file?" + query, "PUT", files[item["path"]])


def finished():
    for _ in range(90):
        items = call(base)["items"]
        if len(items) == len(files) and all(item["status"] in ("done", "error", "skipped") for item in items):
            return {item["path"]: item for item in items}
        time.sleep(1)
    raise AssertionError("Timed out waiting for fixture materials")


items = finished()
for name in files:
    item = items[name]
    if name.startswith("fixture."):
        assert item["status"] == "done" and source in item["preview"], (name, item["status"])
    else:
        assert item["status"] == "error", (name, item["status"])
        note = item.get("note_en") or item.get("note") or ""
        assert ("No extractable" if name == "blank.pdf" else "200,000") in note, (name, note)
        print(name, note)
blank = items["blank.pdf"]
call(base + "/item/" + blank["iid"] + "/retry", "POST", {})
assert finished()["blank.pdf"]["status"] == "error"
print("Four real document previews matched. Empty PDF and long DOCX returned errors. Empty PDF retry preserved the item.")
