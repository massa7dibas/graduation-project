const nodemailer = require("nodemailer");

let transporter;

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }

  return transporter;
}

async function sendExamInvitationEmail({
  to,
  companyName,
  hrName,
  traineeName,
  examTitle,
  scheduledAt,
  durationMinutes,
  topics,
  overviewText,
  examLink,
}) {
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;

  if (!smtpUser || !smtpPass) {
    const error = new Error("SMTP_USER and SMTP_PASS must be configured");
    error.code = "SMTP_NOT_CONFIGURED";
    throw error;
  }

  const topicItems = (topics || [])
    .filter(Boolean)
    .map((topic) => `<li>${topic}</li>`)
    .join("");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #17324d; line-height: 1.6;">
      <h2>Exam Invitation</h2>
      <p>Hello ${traineeName},</p>
      <p>You are authorized to take the <strong>${examTitle}</strong> exam for <strong>${companyName}</strong>.</p>
      <p>HR Contact: <strong>${hrName}</strong></p>
      <p>Scheduled at: <strong>${new Date(scheduledAt).toLocaleString("en-US")}</strong></p>
      <p>Duration: <strong>${durationMinutes} minutes</strong></p>
      ${overviewText ? `<p>Details: ${overviewText}</p>` : ""}
      ${topicItems ? `<p>Exam sections:</p><ul>${topicItems}</ul>` : ""}
      <p><a href="${examLink}">Open exam</a></p>
      <p>You must login with your trainee account before taking the exam.</p>
    </div>
  `;

  await getTransporter().sendMail({
    from: smtpUser,
    to,
    subject: `${companyName} exam invitation`,
    html,
  });
}

async function sendInterviewInvitationEmail({
  to,
  companyName,
  hrName,
  traineeName,
  trainerName,
  scheduledAt,
  durationMinutes,
  notes,
  meetingLink,
}) {
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;

  if (!smtpUser || !smtpPass) {
    const error = new Error("SMTP_USER and SMTP_PASS must be configured");
    error.code = "SMTP_NOT_CONFIGURED";
    throw error;
  }

  const html = `
    <div style="font-family: Arial, sans-serif; color: #17324d; line-height: 1.6;">
      <h2>Interview Invitation</h2>
      <p>Hello ${traineeName},</p>
      <p>You are invited to an interview with <strong>${companyName}</strong>.</p>
      <p>HR Contact: <strong>${hrName}</strong></p>
      <p>Trainer Interviewer: <strong>${trainerName}</strong></p>
      <p>Scheduled at: <strong>${new Date(scheduledAt).toLocaleString("en-US")}</strong></p>
      <p>Duration: <strong>${durationMinutes} minutes</strong></p>
      ${notes ? `<p>Notes: ${notes}</p>` : ""}
      <p><a href="${meetingLink}">Join interview room</a></p>
      <p>You must login with your trainee account before joining.</p>
    </div>
  `;

  await getTransporter().sendMail({
    from: smtpUser,
    to,
    subject: `${companyName} interview invitation`,
    html,
  });
}

module.exports = {
  sendExamInvitationEmail,
  sendInterviewInvitationEmail,
};
