"""Extract selectable text from one local document. Reads bytes on stdin."""
import io
import sys
import zipfile


def extract(kind, stream):
    if kind == "pdf":
        from pypdf import PdfReader
        return (page.extract_text() or "" for page in PdfReader(stream).pages)
    with zipfile.ZipFile(stream) as archive:
        if sum(info.file_size for info in archive.infolist()) > 120 * 1024 * 1024:
            raise ValueError("Expanded archive exceeds limit")
    stream.seek(0)
    if kind == "docx":
        from docx import Document
        document = Document(stream)
        return (line for block in document.iter_inner_content() for line in
                ([block.text] if hasattr(block, "text") else
                 ["\t".join(cell.text for cell in row.cells) for row in block.rows]))
    if kind == "pptx":
        from pptx import Presentation
        slides = Presentation(stream).slides
        return (shape.text for slide in slides for shape in slide.shapes if shape.has_text_frame)
    if kind == "xlsx":
        from openpyxl import load_workbook
        workbook = load_workbook(stream, read_only=True, data_only=True)
        return ("\t".join("" if value is None else str(value) for value in row)
                for sheet in workbook for row in sheet.values)
    raise ValueError("Unsupported document")


if __name__ == "__main__":
    try:
        left = 200000
        for paragraph in extract(sys.argv[1], io.BytesIO(sys.stdin.buffer.read())):
            text = paragraph.strip()
            if text:
                if len(text) > left:
                    sys.exit(3)
                sys.stdout.write(text + "\n")
                left -= len(text) + 1
    except Exception:
        sys.exit(1)
