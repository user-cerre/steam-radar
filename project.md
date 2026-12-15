**Web Development 2026**
**MDM - University of Coimbra**

---

# Project — Desktop Application

This is a group project for **two students**. The goal is for each group to design and develop a responsive desktop application using Electron. Here are some project ideas to consider:

- A replacement for an under-featured or substandard tool used in one of your courses.
- 2D game that does not require canvas (TCG, quizes, puzzles, word game).
- Hiking/travel guide.
- Budget/expense tracker.
- Recipe/meal planner.
- Book/movie/art explorer.

### Requirements

The following requirements must be met:

- Application must be a **single web page** application, and run both as a native application using Electron.
- Server must be hosted and working on the department's server, to be provided for this course.
- Server must be written using Node.js, using the **native http**.
- App data must be stored on the server using MongoDB.
- Development must be made using a gitlab/github repository, with proper commits.
- No external libraries besides MongoDB and Electron may be used.

### Nice to Have

When looking to increase project complexity for higher grades, here are some ideas for features that would be highly regarded:

- Features that require intricate database structure or interactions, such as relations between collections.
- User accounts (username/password pairs) with user data saved on the cloud.
- Parts of the app be load on demand.
- OAuth for user authentication.
- Server support for web version with [state history urls](https://developer.mozilla.org/en-US/docs/Web/API/History/state).

### Milestone 1 (Proposal)

Each group must prepare and make a presentation (5 minute max) in class explaining their concept for the application, with the goal of receiving feedback.

**Materials to Submit**

- Names/student IDs of the student pair.
- Slideshow for the presentation (pdf), with mockups of the intended design and diagram of the planned database structure.

**Evaluation Criteria**

- Clarity of presentation.

**Submission Deadline**
Materials must be submitted through **Inforestudante** by **23:59 a.m. on November 23th, 2025** (Coimbra Time). Presentations will be held on the **24th of November**, during the class, and be worth **20%** of the final project grade. Presentation order will be chosen randomly starting at **9:00am**, so make sure to be on time for class.

### Milestone 2 (Launch)

By this milestone, each group must have their application up and running on the server provided by the department for this purpose.

**Materials to Submit**
Url to the project's repository, built using `pnpm`, and containing:

- A `README.md` file with:
  - Project description, with image of the app.
  - Clear instructions for running the electron app, which must automatically connect to the live server.
  - Clear instructions for starting the mongodb and server locally.
  - Link to the live Node server hosted on the department's server and a table describing its API.
  - A table with a clear list of what each student did for the project.
- The full source code of the project:
  - `/client` with all the files required by the electron app.
  - `/server` with the server code and a node script for initializing the database with demo data.
  - A `.gitignore` that makes sure `node_modules` and other environment files are **never** commited to the repo.

> ⚠️ Ensure no sensitive or personal information (e.g., database passwords) is committed to the repository, as it will always be public, even if deleted.

**Evaluation Criteria**

- Complexity of work done
- Quality of execution:
  - Visual rigor and user experience
  - Usage of modern HTML/CSS/JS features
  - Readability and organization of the code (as per the principles discussed in class)
- Organization of the development process using git 
  - Commit often
  - Clear descriptive commit messages

**Submission Deadline**
Materials must be submitted through **Inforestudante** by **11:59 p.m. on December 22th, 2025** (Coimbra Time). The project accounts for **60%** of the final course grade. Grading will be done per-group in **January 2026**, with booking through slots. Students will be expected to be able to explain all details of their code.