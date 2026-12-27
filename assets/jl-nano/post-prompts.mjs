const postQuestions = {
  control: [
    ["What should I focus on when I can't control everything?", /focus on what i can control/i],
  ],
  generalist: [
    ["Why do you favor breadth in tech?", /tech generalist.*broad knowledge/i],
  ],
  "jl-nano": [
    ["What is JL-1.0 Nano and what does it do on this website?", /trained JL-1\.0 Nano.*browser.*bio/i],
  ],
  "my-all-time-favorite-books": [
    ["What are your favorite books?", /managing oneself.*factfulness/i],
  ],
  norms: [
    ["Why do I question norms?", /question conventions.*experiment/i],
  ],
  principles: [
    ["What are my personal principles?", /integrity.*mastery.*quality time/i],
  ],
  "product-resources-list": [
    ["Where should I start learning product management?", /the product index/i],
    ["What product management books do you recommend?", /inspired.*good strategy bad strategy/i],
  ],
  relationships: [
    ["What app did I build to stay in touch?", /foreva.*stay in touch/i],
  ],
  the_timeless_life_compass: [
    ["How do values and principles work together?", /core values.*principles.*consistent/i],
  ],
  "upward-books": [
    ["What do you mean by upward books?", /upward book.*expectations/i],
  ],
};

export const postIds = Object.keys(postQuestions);

export function postPreview(model, id) {
  const questions = Object.hasOwn(postQuestions, id) ? postQuestions[id] : [];
  const answers = questions.flatMap(([question, relevant]) => {
    let answer = "";
    for (const partial of model.generate(question)) answer = partial;
    return answer.endsWith(".") && relevant.test(answer) ? [answer.replaceAll(" - ", "-")] : [];
  });
  return answers.length ? answers.join(" ") : null;
}
