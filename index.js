const express = require("express");
const app = express();
const cors = require("cors");
const mongoose = require("mongoose");

app.use(express.json());
app.use(cors());

// Progress tracking with control flags
let progress = { total: 0, sent: 0, failed: 0, status: "idle" };
let shouldStop = false;
let shouldPause = false;
let currentEmailList = [];
let currentMessage = "";

mongoose
  .connect(
    "mongodb+srv://sudharsans:testingbulk@cluster1.qnbfety.mongodb.net/passkey?appName=Cluster1"
  )
  .then(function () {
    console.log("database connected");


    const credential = mongoose.model("credential", {}, "bulkmail");


    app.get("/", function (req, res) {
      res.send("hi");
    });


    app.get("/sendmail/progress", function (req, res) {
      res.json(progress);
    });

    // Stop endpoint
    app.post("/sendmail/stop", function (req, res) {
      if (progress.status === "running" || progress.status === "paused") {
        shouldStop = true;
        shouldPause = false;
        progress.status = "stopped";
        console.log("Stop requested");
        res.json({ success: true, message: "Stopping email process" });
      } else {
        res.json({ success: false, message: "No active process to stop" });
      }
    });

    // Pause endpoint
    app.post("/sendmail/pause", function (req, res) {
      if (progress.status === "running") {
        shouldPause = true;
        progress.status = "paused";
        console.log("Pause requested");
        res.json({ success: true, message: "Email process paused" });
      } else {
        res.json({ success: false, message: "No active process to pause" });
      }
    });

    // Resume endpoint
    app.post("/sendmail/resume", function (req, res) {
      if (progress.status === "paused") {
        shouldPause = false;
        progress.status = "running";
        console.log("Resume requested");
        res.json({ success: true, message: "Email process resumed" });
      } else {
        res.json({ success: false, message: "No paused process to resume" });
      }
    });

    app.post("/sendmail", function (req, res) {
      var msg = req.body.msg;
      var emaillist = req.body.emaillist;

      // Validate input
      if (!msg || !Array.isArray(emaillist) || emaillist.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Invalid request. Message and email list are required."
        });
      }

      credential
        .find()
        .then(function (data) {
          if (!data || data.length === 0) {
            console.error("No credentials found");
            return res.status(500).json({
              success: false,
              message: "Server configuration error"
            });
          }

          const nodemailer = require("nodemailer");
          const transporter = nodemailer.createTransport({
            service: "gmail",
            auth: {
              user: data[0].toJSON().user,
              pass: data[0].toJSON().pass,
            },
          });

          // Reset control flags
          shouldStop = false;
          shouldPause = false;
          currentEmailList = emaillist;
          currentMessage = msg;

          // Initialize progress
          progress = {
            total: emaillist.length,
            sent: 0,
            failed: 0,
            status: "running",
          };

          // Send emails asynchronously
          (async function () {
            try {
              for (var i = 0; i < emaillist.length; i++) {
                // Check for stop
                if (shouldStop) {
                  console.log("Email sending stopped by user");
                  progress.status = "stopped";
                  break;
                }

                // Check for pause
                while (shouldPause && !shouldStop) {
                  await new Promise((resolve) => setTimeout(resolve, 500));
                }

                // If stopped during pause, break
                if (shouldStop) {
                  console.log("Email sending stopped during pause");
                  progress.status = "stopped";
                  break;
                }

                // Send email
                try {
                  await transporter.sendMail({
                    from: "sudharsans371@gmail.com",
                    to: emaillist[i],
                    subject: "Bulk Mail automation system",
                    text: msg,
                  });
                  progress.sent++;
                  console.log(`Email sent to ${emaillist[i]} (${progress.sent}/${progress.total})`);
                } catch (error) {
                  progress.failed++;
                  console.error(`Failed to send email to ${emaillist[i]}:`, error.message);
                  // Continue with next email instead of stopping
                }
              }

              // Final status
              if (progress.status !== "stopped") {
                progress.status = "done";
              }

              console.log(`Email process completed. Sent: ${progress.sent}, Failed: ${progress.failed}`);
            } catch (error) {
              console.error("Unexpected error in email loop:", error);
              progress.status = "error";
            }
          })();

          // Return immediately with accepted status
          res.json({
            success: true,
            message: "Email sending started",
            total: emaillist.length
          });
        })
        .catch(function (err) {
          console.error("Error fetching credentials:", err.message);
          progress.status = "error";
          res.status(500).json({
            success: false,
            message: "Database error: " + err.message
          });
        });
    });
  })
  .catch(function (err) {
    console.error("DB ERROR:", err.message);
  });
app.listen(4000, function () {
  console.log("server started.....");
});
