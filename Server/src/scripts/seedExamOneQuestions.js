const pool = require("../config/db");

const questions = [
  {
    question_type: "true_false",
    question_text: "In SQL, adding an index can improve SELECT performance, but it may slow down INSERT and UPDATE operations.",
    points: 1,
    options_json: null,
    correct_answer_text: "true",
    explanation: "SQL fundamentals about indexing trade-offs.",
    visible_test_cases_json: null,
    hidden_test_cases_json: null,
  },
  {
    question_type: "mcq",
    question_text: "Which data structure gives average O(1) lookup time for key-based access?",
    points: 2,
    options_json: JSON.stringify(["Array", "Linked List", "Hash Table", "Binary Tree"]),
    correct_answer_text: "Hash Table",
    explanation: "Data Structures: average-case complexity.",
    visible_test_cases_json: null,
    hidden_test_cases_json: null,
  },
  {
    question_type: "fill_blank",
    question_text: "In OOP, the principle that hides the internal state of an object and exposes controlled access is ___ .",
    points: 2,
    options_json: JSON.stringify({
      beforeText:
        "In OOP, the principle that hides the internal state of an object and exposes controlled access is",
      afterText: ".",
    }),
    correct_answer_text: "encapsulation",
    explanation: "OOP principle.",
    visible_test_cases_json: null,
    hidden_test_cases_json: null,
  },
  {
    question_type: "mcq",
    question_text: "Which SQL clause is used to filter aggregated rows after GROUP BY?",
    points: 3,
    options_json: JSON.stringify(["WHERE", "ORDER BY", "HAVING", "LIMIT"]),
    correct_answer_text: "HAVING",
    explanation: "SQL aggregation.",
    visible_test_cases_json: null,
    hidden_test_cases_json: null,
  },
  {
    question_type: "mcq",
    question_text: "What is the output of this Java code after c.add() is called?",
    points: 5,
    options_json: JSON.stringify([
      "10",
      "15",
      "Compilation error",
      "null",
    ]),
    correct_answer_text: "15",
    explanation: "OOP and code reading.",
    visible_test_cases_json: null,
    hidden_test_cases_json: null,
  },
  {
    question_type: "mcq",
    question_text: "You are building a print queue where the first document sent must be the first printed. Which data structure fits best?",
    points: 4,
    options_json: JSON.stringify(["Stack", "Queue", "Heap", "Hash Map"]),
    correct_answer_text: "Queue",
    explanation: "FIFO scenario from Data Structures.",
    visible_test_cases_json: null,
    hidden_test_cases_json: null,
  },
  {
    question_type: "true_false",
    question_text: "In OOP, polymorphism allows the same interface method call to behave differently depending on the actual object.",
    points: 6,
    options_json: null,
    correct_answer_text: "true",
    explanation: "OOP polymorphism.",
    visible_test_cases_json: null,
    hidden_test_cases_json: null,
  },
  {
    question_type: "coding",
    question_text:
      "Read an integer n, then read n space-separated integers and print the maximum number.",
    points: 10,
    options_json: JSON.stringify({
      prompt: "Read an integer n, then read n space-separated integers and print the maximum number.",
      language: "javascript",
      starterCode:
        "const fs = require('fs');\nconst input = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst n = input[0] || 0;\nconst numbers = input.slice(1, n + 1);\n\n// Write your solution here\n",
    }),
    correct_answer_text:
      "const fs = require('fs'); const input = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number); const n = input[0] || 0; const numbers = input.slice(1, n + 1); console.log(Math.max(...numbers));",
    explanation: "Problem solving with stdin/stdout and hidden evaluation.",
    visible_test_cases_json: JSON.stringify([
      { input: "3\n1 5 2", expected: "5" },
      { input: "4\n-3 -1 -7 -2", expected: "-1" },
    ]),
    hidden_test_cases_json: JSON.stringify([
      { input: "5\n9 1 4 7 3", expected: "9" },
      { input: "1\n42", expected: "42" },
      { input: "6\n0 0 0 0 0 0", expected: "0" },
      { input: "5\n-10 -20 -3 -40 -5", expected: "-3" },
      { input: "7\n8 12 6 12 3 1 12", expected: "12" },
    ]),
  },
];

async function main() {
  const examId = 1;

  const [examRows] = await pool.query("SELECT id, company_id FROM exams WHERE id = ?", [examId]);
  if (!examRows[0]) {
    throw new Error("Exam id=1 was not found");
  }

  const [trainerRows] = await pool.query(
    "SELECT id FROM users WHERE company_id = ? AND role = 'trainer' AND can_manage_company_exam = 1 ORDER BY id ASC LIMIT 1",
    [examRows[0].company_id]
  );

  if (!trainerRows[0]) {
    throw new Error("No trainer with exam management permission found for exam company");
  }

  const trainerId = trainerRows[0].id;

  await pool.query("DELETE FROM trainee_recommendations WHERE source = 'ai' AND company_id = ?", [examRows[0].company_id]);
  await pool.query("DELETE FROM exam_attempts WHERE exam_id = ?", [examId]);
  await pool.query(
    "UPDATE exam_invitations SET exam_started_at = NULL, exam_session_token = NULL, last_opened_at = NULL WHERE exam_id = ?",
    [examId]
  );
  await pool.query("DELETE FROM exam_questions WHERE exam_id = ?", [examId]);

  for (const question of questions) {
    await pool.query(
      `INSERT INTO exam_questions
       (exam_id, question_type, question_text, points, options_json, correct_answer_text, explanation,
        visible_test_cases_json, hidden_test_cases_json, created_by_trainer_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        examId,
        question.question_type,
        question.question_text,
        question.points,
        question.options_json,
        question.correct_answer_text,
        question.explanation,
        question.visible_test_cases_json,
        question.hidden_test_cases_json,
        trainerId,
      ]
    );
  }

  const [rows] = await pool.query(
    "SELECT id, question_type, points, question_text FROM exam_questions WHERE exam_id = ? ORDER BY id ASC",
    [examId]
  );

  console.log(JSON.stringify({ examId, inserted: rows.length, questions: rows }, null, 2));
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
