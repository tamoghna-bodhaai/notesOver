# Attachment menu and camera QA

The menu follows the reference’s anchored list and divider. The rounded surface, typography, icons, focus indicators, and green accents follow the existing xplAIn composer.

## Visual evidence

- [Gemini menu reference](/tmp/codex-clipboard-4517a800-06d3-4c23-965b-fe9688c6d18e.png) and [xplAIn composer reference](/tmp/codex-clipboard-c6c696b8-2879-4fc6-a416-19e9ed55097c.png) are both 1920 × 1080 pixels, including browser chrome. The xplAIn reference shows the menu closed.
- [Side-by-side comparison](/home/excel/.codex/visualizations/2026/12/14/01a2732c-60b5-7583-aa68-7353da3b0a56/attachment-design-comparison.jpg) includes a full student-home comparison, a focused attachment-menu comparison, and the photo review.
- The [local menu screenshot](/home/excel/.codex/visualizations/2026/12/14/01a2732c-60b5-7583-aa68-7353da3b0a56/attachment-menu.jpg) is 971 × 798 pixels from the demo student home in the in-app browser. The measured CSS viewport was 981 × 806 at device pixel ratio 1. The [camera review screenshot](/home/excel/.codex/visualizations/2026/12/14/01a2732c-60b5-7583-aa68-7353da3b0a56/camera-review.jpg) is 1280 × 720 pixels from a temporary fixture.
- The comparison crops browser chrome and scales views to fit the evidence sheet. The references differ in resolution, content, and theme. The visual check covers attachment controls and local styling.

## Findings

- The document format hint fits the menu width. Icons and row labels align, and the divider separates file pickers from camera capture. The menu aligns with the paperclip and fits the measured 388 × 738 CSS-pixel student viewport.
- The composer and menu use the same foreground, surface, accent, and elevation tokens. The preview preserves the frame’s aspect ratio and uses a legible dark backdrop. The camera review renders the captured JPEG.
- No actionable P0, P1, or P2 visual findings.

## Interaction checks

- Opened the filtered native file pickers and selected a PNG and a TXT. Both appeared in the student composer and could be removed.
- Checked keyboard navigation and Escape dismissal. Confirmed the unavailable-camera state and the image-picker fallback.
- Used a synthetic camera stream to verify the live preview, capture, retake, attachment, focus return to the message field, and submission of a JPEG with a typed question. The fixture checked the composer payload locally.
- Checked the browser console for errors during the menu and synthetic camera flows. No errors appeared. A physical camera and a model-generated answer were outside the verified paths.

final result: passed
