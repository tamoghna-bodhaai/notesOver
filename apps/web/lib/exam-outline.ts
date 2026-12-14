import subjects from "./exam-subjects.json";
import syllabuses from "./exam-syllabuses.json";
import subtopics from "./exam-subtopics.json";

export const jeePapers = {
  "Paper 1 · B.E. / B.Tech.": ["math", "physics", "chem"],
  "Paper 2A · B.Arch.": ["math", "apt", "architecture", "draw"],
  "Paper 2B · B.Planning": ["math", "apt", "architecture", "planning"],
};

// Section and topic names, not array positions, identify shared content.
const children: Record<string, Record<string, string[]>> = subtopics;
export function examOutline(exam: string, search = "", paper = "") {
  const ids = exam === "JEE Main" && paper ? jeePapers[paper as keyof typeof jeePapers] :
    syllabuses[exam as keyof typeof syllabuses];
  const terms = search.toLowerCase().trim().split(/\s+/);
  return ids.map(id => {
    const section = subjects[id as keyof typeof subjects];
    const topics = section.topics.map(topic => {
      const name = section.title + " — " + topic;
      const items = children[id][topic].filter(child => {
        const path = (name + " " + child).toLowerCase();
        return terms.every(term => path.includes(term));
      });
      return { name, topic, items };
    }).filter(t => t.items.length);
    return { id, title: section.title, topics };
  }).filter(s => s.topics.length);
}

export function examSelection(checked: Set<string>, custom: string) {
  const names = [...checked, ...custom.split("\n").map(line => line.trim()).filter(Boolean)];
  return new Set(names.map(name => "topic:" + name));
}
