import io
from typing import Any, Dict, Optional
from xml.sax.saxutils import escape
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from reportlab.pdfgen import canvas


NAVY = colors.HexColor("#0F172A")
TEAL = colors.HexColor("#14B8A6")
TEAL_DARK = colors.HexColor("#0F766E")
VIOLET = colors.HexColor("#7C3AED")
SLATE_900 = colors.HexColor("#0F172A")
SLATE_700 = colors.HexColor("#334155")
SLATE_500 = colors.HexColor("#64748B")
SLATE_100 = colors.HexColor("#F1F5F9")
BORDER = colors.HexColor("#CBD5E1")
WARN_BG = colors.HexColor("#FEF3C7")
WARN_TXT = colors.HexColor("#92400E")


def _esc(val: Any) -> str:
    if val is None:
        return ""
    return escape(str(val))


def _format_mode(mode: str) -> str:
    return {
        "free_speech": "Free Speech Analysis",
        "interview": "Interview Practice",
        "presentation": "Presentation Practice",
        "daily": "Daily Speaking Practice",
    }.get(mode or "free_speech", (mode or "Free Speech").replace("_", " ").title())


class BrandedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        total = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self._draw_chrome(total)
            super().showPage()
        super().save()

    def _draw_chrome(self, total_pages: int):
        self.saveState()
        # Top accent strip
        self.setFillColor(NAVY)
        self.rect(0, 778, 612, 14, stroke=0, fill=1)
        self.setFillColor(TEAL)
        self.rect(0, 774, 180, 4, stroke=0, fill=1)

        # Header text
        self.setFont("Helvetica-Bold", 8.5)
        self.setFillColor(NAVY)
        self.drawString(50, 756, "TALKNOVA AI")
        self.setFont("Helvetica", 8.5)
        self.setFillColor(SLATE_500)
        self.drawString(126, 756, "— Speech Intelligence & Communication Coaching Report")
        self.setStrokeColor(BORDER)
        self.setLineWidth(0.5)
        self.line(50, 748, 562, 748)

        # Footer
        self.line(50, 50, 562, 50)
        self.setFont("Helvetica", 8)
        self.setFillColor(SLATE_500)
        self.drawString(50, 36, "TalkNova AI · Measured metrics are deterministic; AI feedback source is explicitly labelled.")
        self.drawRightString(562, 36, f"Page {self._pageNumber} of {total_pages}")
        self.restoreState()


def build_evaluation_pdf(
    eval_data: Dict[str, Any],
    historical_context: Optional[Dict[str, Any]] = None,
) -> io.BytesIO:
    """
    Compiles a professionally styled multi-section PDF report with XML-safe escaping.
    Includes scoring breakdown, acoustic metrics, transcript, coaching advice,
    suggested exercises, and historical comparison when enough records exist.
    """
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        leftMargin=50,
        rightMargin=50,
        topMargin=68,
        bottomMargin=64,
    )

    styles = getSampleStyleSheet()
    s_title = ParagraphStyle("Title", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=22, leading=26, textColor=NAVY, spaceAfter=4)
    s_sub = ParagraphStyle("Sub", parent=styles["Normal"], fontName="Helvetica", fontSize=9.5, leading=13, textColor=SLATE_500, spaceAfter=14)
    s_h2 = ParagraphStyle("H2", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=12.5, leading=16, textColor=NAVY, spaceBefore=12, spaceAfter=6, keepWithNext=True)
    s_body = ParagraphStyle("Body", parent=styles["Normal"], fontName="Helvetica", fontSize=9, leading=13, textColor=SLATE_700, spaceAfter=5)
    s_small = ParagraphStyle("Small", parent=styles["Normal"], fontName="Helvetica", fontSize=8, leading=11, textColor=SLATE_500, spaceAfter=4)
    s_bullet = ParagraphStyle("Bullet", parent=s_body, leftIndent=14, firstLineIndent=-9, spaceAfter=3.5)
    s_notice = ParagraphStyle("Notice", parent=styles["Normal"], fontName="Helvetica-Oblique", fontSize=8.5, leading=12, textColor=WARN_TXT)

    scores = eval_data.get("scores", {}) or {}
    metrics = eval_data.get("metrics", {}) or {}
    acoustic = eval_data.get("acoustic", {}) or {}
    feedback = eval_data.get("feedback", {}) or {}
    content_fb = eval_data.get("contentFeedback", {}) or {}
    ai_source = eval_data.get("aiSource", "fallback")
    mode_label = _format_mode(eval_data.get("practiceMode", "free_speech"))

    story = []

    # Cover / Header summary
    story.append(Paragraph("Speech Evaluation Report", s_title))
    meta_line = f"{_esc(mode_label)} · {_esc(eval_data.get('date', ''))} · Session ID: {_esc(str(eval_data.get('id', ''))[:8])}"
    story.append(Paragraph(meta_line, s_sub))

    if eval_data.get("promptText") or eval_data.get("topic"):
        topic_text = eval_data.get("topic") or ""
        prompt_text = eval_data.get("promptText") or ""
        label_str = f"<b>Topic / Prompt:</b> {_esc(topic_text)}"
        if prompt_text and prompt_text != topic_text:
            label_str += f" — {_esc(prompt_text)}"
        prompt_tbl = Table([[Paragraph(label_str, s_body)]], colWidths=[512])
        prompt_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), SLATE_100),
            ("LEFTPADDING", (0, 0), (-1, -1), 10),
            ("RIGHTPADDING", (0, 0), (-1, -1), 10),
            ("TOPPADDING", (0, 0), (-1, -1), 7),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
            ("LINEBEFORE", (0, 0), (0, -1), 3, TEAL),
        ]))
        story.append(prompt_tbl)
        story.append(Spacer(1, 10))

    # Hero KPI Strip
    overall = int(scores.get("overall", 0))
    kpi_data = [
        [
            Paragraph(f"<font size=7 color='#64748B'>OVERALL SCORE</font><br/><font size=18 color='#0F766E'><b>{overall}/100</b></font>", s_body),
            Paragraph(f"<font size=7 color='#64748B'>CATEGORY</font><br/><font size=11 color='#0F172A'><b>{_esc(eval_data.get('performance_category', 'Average'))}</b></font>", s_body),
            Paragraph(f"<font size=7 color='#64748B'>SPEAKING PACE</font><br/><font size=11 color='#0F172A'><b>{int(eval_data.get('wpm', 0))} WPM</b></font>", s_body),
            Paragraph(f"<font size=7 color='#64748B'>DURATION / WORDS</font><br/><font size=11 color='#0F172A'><b>{float(eval_data.get('duration', 0)):.1f}s · {int(eval_data.get('wordCount', 0))}w</b></font>", s_body),
        ]
    ]
    kpi_tbl = Table(kpi_data, colWidths=[128, 128, 128, 128])
    kpi_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), SLATE_100),
        ("BOX", (0, 0), (-1, -1), 0.75, BORDER),
        ("INNERGRID", (0, 0), (-1, -1), 0.5, BORDER),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
    ]))
    story.append(kpi_tbl)
    story.append(Spacer(1, 10))

    # Metric-Wise Breakdown Table
    story.append(Paragraph("Metric-Wise Score Breakdown", s_h2))
    weights = metrics.get("weights", {}) or {}
    metric_rows = [
        [
            Paragraph("<b>Dimension</b>", s_body),
            Paragraph("<b>Score</b>", s_body),
            Paragraph("<b>Weight</b>", s_body),
            Paragraph("<b>Key Measured Detail</b>", s_body),
        ],
        [
            "Fluency",
            f"{int(scores.get('fluency', 0))}/100",
            f"{int(round(weights.get('fluency', 0.22)*100))}%",
            _esc((metrics.get("fluency") or {}).get("explanation", f"{eval_data.get('wpm', 0)} WPM, {eval_data.get('fillerCount', 0)} fillers")),
        ],
        [
            "Clarity",
            f"{int(scores.get('clarity', 0))}/100",
            f"{int(round(weights.get('clarity', 0.22)*100))}%",
            _esc((metrics.get("clarity") or {}).get("explanation", "Sentence structure and readability analysis.")),
        ],
        [
            "Vocabulary",
            f"{int(scores.get('vocabulary', 0))}/100",
            f"{int(round(weights.get('vocabulary', 0.16)*100))}%",
            _esc((metrics.get("vocabulary") or {}).get("explanation", "Word diversity and repetition check.")),
        ],
        [
            "Delivery (Audio)",
            f"{int(scores.get('delivery', 0))}/100" if (metrics.get("delivery") or {}).get("measured", acoustic.get("measured", False)) else "N/A",
            f"{int(round(weights.get('delivery', 0.22)*100))}%" if weights.get("delivery") else "—",
            _esc((metrics.get("delivery") or {}).get("explanation", "Acoustic delivery metrics from audio signal analysis.")),
        ],
        [
            "Grammar",
            f"{int(scores.get('grammar', 0))}/100",
            f"{int(round(weights.get('grammar', 0.18)*100))}%",
            _esc((metrics.get("grammar") or {}).get("explanation", "Rule-based grammar and structure checks.")),
        ],
    ]
    if scores.get("pronunciation") is not None:
        metric_rows.append([
            "Pronunciation Proxy*",
            f"{int(scores['pronunciation'])}/100",
            "Info",
            _esc((metrics.get("pronunciation") or {}).get("explanation", "ASR intelligibility proxy.")),
        ])
    if scores.get("content") is not None:
        metric_rows.append([
            "Content Structure*",
            f"{int(scores['content'])}/100",
            "Separate",
            _esc("Evaluated separately from spoken communication quality."),
        ])

    # Wrap string cells in Paragraph for proper line wrapping
    wrapped_rows = []
    for r_idx, row in enumerate(metric_rows):
        if r_idx == 0:
            wrapped_rows.append(row)
        else:
            wrapped_rows.append([
                Paragraph(f"<b>{_esc(row[0])}</b>", s_body),
                Paragraph(f"<font color='#0F766E'><b>{_esc(row[1])}</b></font>", s_body),
                Paragraph(_esc(row[2]), s_small),
                Paragraph(row[3], s_small),
            ])

    m_tbl = Table(wrapped_rows, colWidths=[102, 58, 52, 300], repeatRows=1)
    m_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, SLATE_100]),
        ("BOX", (0, 0), (-1, -1), 0.5, BORDER),
        ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(m_tbl)
    story.append(Paragraph("*Pronunciation Proxy is an ASR-based intelligibility indicator (not phoneme-level forced alignment). Content Structure is scored independently from communication delivery.", s_small))

    # Acoustic Signals Table (only if measured)
    if acoustic.get("measured"):
        story.append(Paragraph("Acoustic Delivery Measurements (Audio Signal Analysis)", s_h2))
        ac_rows = [
            [
                Paragraph("<b>Pitch Variation</b>", s_small),
                Paragraph(f"{_esc(acoustic.get('pitchVariationLabel', 'N/A'))} ({acoustic.get('pitchMeanHz', '—')} Hz median)", s_small),
                Paragraph("<b>Volume Consistency</b>", s_small),
                Paragraph(f"{acoustic.get('volumeConsistencyScore', '—')}/100 ({_esc(acoustic.get('energyLabel', ''))})", s_small),
            ],
            [
                Paragraph("<b>Speaking Ratio</b>", s_small),
                Paragraph(f"{int(round(float(acoustic.get('speechRatio', 0))*100))}% voiced ({acoustic.get('speakingDurationSeconds', 0)}s)", s_small),
                Paragraph("<b>Pauses</b>", s_small),
                Paragraph(f"{acoustic.get('pauseCount', 0)} total · {acoustic.get('longPauseCount', 0)} long (≥1.2s)", s_small),
            ],
            [
                Paragraph("<b>Rhythm Score</b>", s_small),
                Paragraph(f"{acoustic.get('rhythmScore', '—')}/100", s_small),
                Paragraph("<b>Audio Quality</b>", s_small),
                Paragraph(f"{_esc(acoustic.get('audioQualityLabel', 'Good'))} · {acoustic.get('dynamicRangeDb', 0)} dB range", s_small),
            ],
        ]
        ac_tbl = Table(ac_rows, colWidths=[105, 151, 110, 146])
        ac_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), SLATE_100),
            ("BOX", (0, 0), (-1, -1), 0.5, BORDER),
            ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ]))
        story.append(ac_tbl)

    # Historical Comparison (if available)
    if historical_context and historical_context.get("totalEvaluations", 0) >= 2:
        story.append(Paragraph("Historical Comparison", s_h2))
        avg_all = historical_context.get("avgOverall", 0)
        diff = round(overall - avg_all, 1)
        sign = "+" if diff >= 0 else ""
        comp_text = (
            f"Across <b>{historical_context['totalEvaluations']}</b> recorded sessions, your average overall score is "
            f"<b>{avg_all}/100</b> (best: <b>{historical_context.get('bestScore', overall)}/100</b>). "
            f"This session is <b>{sign}{diff} pts</b> versus your historical average."
        )
        story.append(Paragraph(comp_text, s_body))

    # Page 2: Transcript & AI Coaching
    story.append(PageBreak())
    story.append(Paragraph("AI Coaching & Action Plan", s_title))

    src_label = (
        "Source: Google Gemini AI (qualitative coaching; numeric scores are deterministic)"
        if ai_source == "gemini"
        else "Source: Local Rule-Based Coaching Fallback (GEMINI_API_KEY unavailable or offline)"
    )
    src_tbl = Table([[Paragraph(f"<b>{_esc(src_label)}</b>", s_notice if ai_source != "gemini" else s_small)]], colWidths=[512])
    src_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), WARN_BG if ai_source != "gemini" else SLATE_100),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(src_tbl)
    story.append(Spacer(1, 8))

    story.append(Paragraph("Overall Assessment", s_h2))
    story.append(Paragraph(_esc(feedback.get("overallAssessment") or feedback.get("summary") or "No summary recorded."), s_body))

    def add_bullet_section(title: str, items: list, empty_text: str):
        story.append(Paragraph(title, s_h2))
        if items:
            for item in items:
                story.append(Paragraph(f"&bull; {_esc(item)}", s_bullet))
        else:
            story.append(Paragraph(_esc(empty_text), s_small))

    add_bullet_section("Key Strengths", feedback.get("strengths") or [], "No strengths recorded.")
    add_bullet_section("Improvement Areas", feedback.get("improvements") or [], "No major weaknesses flagged.")
    add_bullet_section("Coaching Suggestions", feedback.get("suggestions") or [], "No specific suggestions available.")

    # Separate Interview/Presentation Content Feedback
    if content_fb and content_fb.get("feedback"):
        add_bullet_section(
            f"Practice Content Structure ({content_fb.get('contentScore', 'N/A')}/100 — separate from communication score)",
            content_fb.get("feedback", []),
            "",
        )

    # Sentence-level corrections
    corrections = feedback.get("sentenceCorrections") or []
    if corrections:
        story.append(Paragraph("Sentence-Level Corrections", s_h2))
        corr_rows = [[Paragraph("<b>Original</b>", s_small), Paragraph("<b>Improved</b>", s_small), Paragraph("<b>Reason</b>", s_small)]]
        for c in corrections[:6]:
            corr_rows.append([
                Paragraph(_esc(c.get("original", "")), s_small),
                Paragraph(_esc(c.get("corrected", "")), s_small),
                Paragraph(_esc(c.get("reason", "")), s_small),
            ])
        ct = Table(corr_rows, colWidths=[165, 185, 162], repeatRows=1)
        ct.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), VIOLET),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, SLATE_100]),
            ("BOX", (0, 0), (-1, -1), 0.5, BORDER),
            ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ]))
        story.append(ct)

    # Vocabulary upgrades
    vocab_alts = feedback.get("vocabularyAlternatives") or []
    if vocab_alts:
        story.append(Paragraph("Vocabulary Upgrade Suggestions", s_h2))
        for va in vocab_alts[:6]:
            alts_str = ", ".join(va.get("alternatives", []))
            tip = va.get("context_tip", "")
            line = f"<b>{_esc(va.get('word', ''))}</b> → {_esc(alts_str)}"
            if tip:
                line += f" <font color='#64748B'>({_esc(tip)})</font>"
            story.append(Paragraph(f"&bull; {line}", s_bullet))

    add_bullet_section(
        "Suggested Practice Exercises",
        feedback.get("practiceRecommendations") or [],
        "Practice a short daily prompt focusing on your lowest-scoring dimension.",
    )

    story.append(Paragraph("Verbatim Transcript", s_h2))
    transcript_safe = _esc(eval_data.get("transcript", "")).replace("\n", "<br/>")
    t_box = Table([[Paragraph(f"<i>\"{transcript_safe}\"</i>", s_body)]], colWidths=[512])
    t_box.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), SLATE_100),
        ("BOX", (0, 0), (-1, -1), 0.5, BORDER),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
    ]))
    story.append(t_box)

    doc.build(story, canvasmaker=BrandedCanvas)
    buffer.seek(0)
    return buffer
