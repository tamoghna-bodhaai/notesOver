/** Decides whether resume_video may close the chat. The tutor sometimes calls it in the same breath as
 *  "does that make sense?", before the learner can reply, so the call alone is not enough. */

// A learner who plainly asks for the video back, in the languages the tutor speaks.
const CONTINUE = /\b(continue|resume|play|go on|go ahead|carry on|move on|next|bye|aage|chalo|chalu|chaliye|shuru|agal|pudhe|cholo)\b|आगे|चलो|चलिए|शुरू|चालू|जारी|पुढे|चला|এগিয়ে|এগোই|চলো|চালাও|শুরু|આગળ|ચાલો|ચાલુ|શરૂ/i;
const ASKS = /[?？]|\b(why|what|how|when|where|which|who|explain|but|kyun|kyu|kyon|kya|kaise|kab|kahan|kaun|lekin|samjhao|batao|keno|kivabe|kemon|kem|kevi|kasa|kase)\b|क्यों|क्या|कैसे|लेकिन|समझाओ|बताओ|का\s|कसे|কেন|কী|কীভাবে|কিন্তু|કેમ|શું|કેવી|પણ/i;
const NOT_YET = /\b(don'?t|do not|not|wait|nahi|nahin|ruko|stop)\b|नहीं|रुको|नाही|থামো|না(?=\s|$)|નથી|નહીં/i;

export class TutorHandover {
  private learner = "";
  private tutor = "";
  private drew = false;
  private turnOver = false;

  /** A whole typed message, or one chunk of a spoken one. */
  heard(text: string, whole = false) {
    // Spoken chunks belong together until the tutor has finished a turn in reply.
    if (whole || this.turnOver) this.learner = this.tutor = "", this.drew = false;
    this.turnOver = false;
    this.learner += text;
  }
  said(text: string) { this.tutor += text; }
  drawn() { this.drew = true; }
  endTurn() { if (this.learner) this.turnOver = true; }

  /** Check once the tutor's last words have played, when both transcripts have arrived. */
  allowed() {
    const learner = this.learner.trim();
    if (!learner) return false;
    const asks = ASKS.test(learner);
    if (learner.length <= 80 && CONTINUE.test(learner) && !NOT_YET.test(learner) && (!asks || /^(can|could|shall|should|may) (we|you|i)\b/i.test(learner))) return true;
    // Otherwise the learner must have just wrapped up ("okay, got it"): the tutor gave only a closing line.
    return !asks && !NOT_YET.test(learner) && !this.drew && !/[?？]/.test(this.tutor) && this.tutor.trim().length <= 160;
  }
}
