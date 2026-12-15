# 🛠️ Student Help Guide: Project Architecture & Deployment

Welcome! This guide is designed to help you understand how your project fits together and how to get it running on the department's server. 

We'll start with the big picture, and then walk through the commands you need to deploy your app (SSH, `screen`, etc.).

---

## 🗺️ 1. Architecture Overview

Before running any commands, it helps to visualize how the internal parts of your project are structured and how they communicate with each other.

![](/project/architecture.webp)

**Key Takeaways:**

* Your Node.js server talks to MongoDB locally on the server.
* Your Electron app (the client) talks to your Node.js server via the network.
* Your Electron app sends HTTP requests, receives JSON responses.

---

## 🚀 2. Development & Deployment Workflow

Now that you know how the app is built, here is how the code gets from your computer to the live server.

![](/project/deploy.webp)

**The Big Picture:**

1. You build and test the app on your computer (**Student computer**) using Node.js, `pnpm`, and local MongoDB.
2. You save your progress and push it to **Git**.
3. You pull the latest code onto the **Remote VM** (the department's server) and start it.

---

## 🔑 3. How to SSH into the Remote VM

To put your code on the server, you first need to log in. To do this, you **need** to be on the DEI network. Then, you use **SSH** (Secure Shell) to start typing on the server's terminal, instead of your own:

**Open your terminal and type:**

```bash
ssh admin@<ip_address>
```

*(The professor will provide the exact `<ip_address>` and an initial password).*

### 🔐 First Login: Changing Your Password

The very first time you log in, you **must** change your password for security. Once you are logged in, type:

```bash
passwd
```

You will be prompted to enter your current password (the one the professor gave you), and then you will be asked to type your new password twice. 

> 💡 **Note:** When typing passwords in the terminal, **nothing will show up on the screen** (no asterisks or dots). Just type it and press `Enter`.

### 📥 Firt Time: Cloning your Repo

To get your code onto the server, you need to clone your Git repository once. Make sure you are in the directory where you want to store your project:

```bash
git clone <your_repository_url>
cd <your_repository_name>
```

---

## 🖥️ 4. Keeping your Server Alive with `screen`

**Why do I need this?**
If you just run `pnpm start` on the server and close your terminal, your app will stop running. To keep it alive in the background, we use a tool called `screen`. It creates a virtual window that stays open even after you disconnect.

### Cheat Sheet for `screen`

| What you want to do           | Command to type            | Explanation                                                                           |
|:----------------------------- |:-------------------------- |:------------------------------------------------------------------------------------- |
| **Create a new session**      | `screen -S <name>`         | Starts a new background session. Name it something memorable, like `screen -S mongo`. |
| **Detach (leave it running)** | Press `Ctrl + A`, then `D` | This safely "hides" the screen and returns you to your normal terminal.               |
| **See active sessions**       | `screen -ls`               | Shows you a list of all the background sessions you have running.                     |
| **Reconnect to a session**    | `screen -r <name>`         | Jumps back into a session you previously detached from.                               |
| **Kill/Stop a session**       | Type `exit`                | Run this *inside* the session to stop the server and close that screen.               |

### Your Step-by-Step Deployment Routine:

1. **Log into the server:**

   ```bash
   ssh admin@<ip_address>
   ```

2. **Start the Database (Screen 1):**
   Start a screen session for MongoDB so it runs continuously in the background.

   ```bash
   screen -S mongo
   ```

   Start the MongoDB service:

   ```bash
   mongod --port <port> --dbpath <your_choice>
   ```

   *Detach from this screen* (`Ctrl + A`, then `D`) so it keeps running.

3. **Initialize the Database (Screen 2):**
   Start a second screen to run your database initializer script. This ensures the database is populated with demo data before the server starts.

   ```bash
   screen -S nodejs
   ```

   Navigate to your project, pull the latest code, and run the initializer:

   ```bash
   cd <your_repo>
   git pull origin
   pnpm install
   node demo-data.js # Or whatever your database init script is called
   ```

4. **Start the Server (in the same `nodejs` screen):**
   After the initializer script finishes running, start your server right there in that same screen:

   ```bash
   node serve.js
   ```

5. **Detach and walk away:** Press `Ctrl + A`, then `D`. 
   *(Congratulations, your database and server are now running in the background! You can close your laptop safely.)*

---

## 🆘 5. Troubleshooting & Common Issues

If things aren't working, check these common student mistakes first:

* **"Error: Port is already in use":** You probably have a ghost Node process running. Find it and kill it:

  ```bash
  lsof -i :<port_number>
  kill -9 <PID>
  ```

* **"Cannot connect to MongoDB":** Make sure MongoDB is actually running on the server. You can check its status with:

  ```bash
  sudo systemctl status mongod
  ```

* **"My screen session won't let me back in":** Sometimes a screen gets stuck. Force it to detach from another terminal and attach to yours:

  ```bash
  screen -d -r <session_id>
  ```
