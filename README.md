LuckyTools Temp Mail Discord Bot
Node.JS/JavaScript 

A Discord bot that generates temporary email addresses directly in DMs using the Mail.tm API.

Features

- Generate temporary email addresses with custom domain selection
- Login to existing emails to check inbox
- View messages (up to 5 most recent)
- Premium role support (1 minute cooldown)
- Free users have 3 minute cooldown
- Leaderboard tracking total emails generated
- Real-time bot presence showing total emails
- DM-only commands (except /start)
- Server tag requirement for access
- Owner block/unblock system

Commands

/egen <domain> - Generate a temporary email address
/domains - Show available email domains
/login <email> <token> - Login to an existing temporary email
/inbox - View messages in your logged-in email inbox
/logout - Logout from your current email session
/topemails - Show top 5 users with the most emails generated
/status - Show bot status and statistics
/info - Show bot information and commands
/start - Send bot info embed to current channel
/block <user> - Block a user from using the bot (Owner only)
/unblock <user> - Unblock a user from using the bot (Owner only)

Setup

Prerequisites:
- Node.js v16 or higher
- Discord Bot Token
- Discord Application ID

Installation:
1. Clone the repository
2. Run npm install
3. Edit index.js and add your bot token and client ID
4. Run node index.js

Configuration (Edit these values in index.js):

const TOKEN = 'YOUR_BOT_TOKEN_HERE';
const CLIENT_ID = 'YOUR_CLIENT_ID_HERE';
const OWNER_ID = 'YOUR_USER_ID_HERE';
const PREMIUM_ROLE_ID = 'YOUR_PREMIUM_ROLE_ID_HERE';
const REQUIRED_TAG_GUILD_ID = 'YOUR_SERVER_ID_HERE';
const REQUIRED_TAG = 'YOUR_TAG_HERE';
const REQUIRED_TAG_INVITE = 'YOUR_INVITE_LINK_HERE';

Files Created

blocklist.json - Stores blocked users
cooldowns.json - Stores cooldown timestamps
history.json - Stores email generation history
stats.json - Stores total emails and commands
email_sessions.json - Stores active email login sessions

Requirements to Use

- Users must have your server tag enabled on their Discord profile
- Bot only works in DMs (except /start command)
- Users must enable DMs from server members

Cooldown System

Premium (has role): 1 minute
Free: 3 minutes
Bot Owner: No cooldown

License: LT

Support: Join our Discord server at https://discord.gg/HusXzg5BAd

Any free hosting should run this if you have trouble setting it up please join the discord above and make a ticket but other then that enjoy this temp mail bot 
