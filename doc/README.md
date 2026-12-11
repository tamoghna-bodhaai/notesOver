# xplAIn documentation

xplAIn is a web application for turning a syllabus topic or a supplied question into an animated explanation. Teachers can build a lesson around those videos, add worked examples and practice, present it in class, and share it with students. Students can revisit the material at their own pace, check supported answers, and ask a voice tutor about a specific moment in a video.

| Guide | What it covers |
| --- | --- |
| [Product and features](features.md) | Teacher, student, and administrator workflows, including how each feature works and why it exists |
| [Technical architecture](architecture.md) | Components, data model, access boundaries, rendering pipeline, live tutor, and document export |
| [API reference](api.md) | Implemented route families, HTTP methods, authorization, and request conventions |
| [Development and operations](operations.md) | Local setup, demo accounts, deployment topology, configuration, and troubleshooting |

## Start with a workflow

- **Teach a chapter.** Create a syllabus lesson, select topics, generate videos, and arrange them with examples and practice. Present the sequence in class, or publish exercises and share a lesson link.
- **Explain a question.** Paste a question or attach a source, review the extracted content, and request a text answer or a narrated video through Quick explanations.
- **Study a shared lesson.** Open the teacher’s link, watch and practise in order, and use a personal invitation to save progress and revisit doubts.
- **Manage school access.** Approve accounts, manage membership, monitor usage, and recover failed video jobs through the scoped admin console.

These guides describe the implementation in this repository. The [original architecture proposal](../ARCHITECTURE.md) records earlier design ideas. The [curriculum package](../packages/curriculum/README.md) documents syllabus sources and review status. The [VisualSpec package](../packages/visual-spec/README.md) is a draft for structured scene descriptions. Today’s production pipeline receives storyboard scenes with visual directions and narration.
