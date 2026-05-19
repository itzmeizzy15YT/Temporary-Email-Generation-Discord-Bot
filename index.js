const { Client, GatewayIntentBits, SlashCommandBuilder, REST, Routes, EmbedBuilder } = require('discord.js');
const axios = require('axios');
const fs = require('fs');

const TOKEN = 'Bot_Token_here';
const CLIENT_ID = 'Bot_Client_id';
const OWNER_ID = 'Owner_id';
const PREMIUM_ROLE_ID = 'Premium_role_id';

const REQUIRED_TAG_GUILD_ID = 'server-id';
const REQUIRED_TAG = 'server_tag_name_here'; 
const REQUIRED_TAG_INVITE = 'https://discord.gg/Your_Invite';

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.DirectMessages
    ]
});

let botStartTime = Date.now();
let blockedUsers = new Set();
let cooldowns = new Map();
let emailHistory = new Map();
let emailSessions = new Map();
let totalEmails = 0;
let totalCommands = 0;
let cachedDomains = [];
let lastDomainFetch = 0;

const BLOCKLIST_FILE = './blocklist.json';
const COOLDOWNS_FILE = './cooldowns.json';
const HISTORY_FILE = './history.json';
const STATS_FILE = './stats.json';
const EMAIL_SESSIONS_FILE = './email_sessions.json';

function loadData() {
    try {
        if (fs.existsSync(BLOCKLIST_FILE)) {
            const data = fs.readFileSync(BLOCKLIST_FILE, 'utf8');
            const parsed = JSON.parse(data);
            blockedUsers = new Set(parsed.blocked || []);
            console.log(`Loaded ${blockedUsers.size} blocked users`);
        }
    } catch (err) {
        console.error('Failed to load blocklist:', err.message);
    }

    try {
        if (fs.existsSync(COOLDOWNS_FILE)) {
            const data = fs.readFileSync(COOLDOWNS_FILE, 'utf8');
            const parsed = JSON.parse(data);
            cooldowns = new Map(Object.entries(parsed));
            console.log(`Loaded ${cooldowns.size} cooldowns`);
        }
    } catch (err) {
        console.error('Failed to load cooldowns:', err.message);
    }

    try {
        if (fs.existsSync(HISTORY_FILE)) {
            const data = fs.readFileSync(HISTORY_FILE, 'utf8');
            const parsed = JSON.parse(data);
            emailHistory = new Map(Object.entries(parsed));
            console.log(`Loaded ${emailHistory.size} user histories`);
        }
    } catch (err) {
        console.error('Failed to load history:', err.message);
    }

    try {
        if (fs.existsSync(STATS_FILE)) {
            const data = fs.readFileSync(STATS_FILE, 'utf8');
            const parsed = JSON.parse(data);
            totalEmails = parsed.totalEmails || 0;
            totalCommands = parsed.totalCommands || 0;
            console.log(`Loaded stats: ${totalEmails} emails, ${totalCommands} commands`);
        }
    } catch (err) {
        console.error('Failed to load stats:', err.message);
    }

    try {
        if (fs.existsSync(EMAIL_SESSIONS_FILE)) {
            const data = fs.readFileSync(EMAIL_SESSIONS_FILE, 'utf8');
            const parsed = JSON.parse(data);
            emailSessions = new Map(Object.entries(parsed));
            console.log(`Loaded ${emailSessions.size} email sessions`);
        }
    } catch (err) {
        console.error('Failed to load email sessions:', err.message);
    }
}

function saveBlocklist() {
    try {
        const data = JSON.stringify({ blocked: Array.from(blockedUsers) }, null, 2);
        fs.writeFileSync(BLOCKLIST_FILE, data);
    } catch (err) {
        console.error('Failed to save blocklist:', err.message);
    }
}

function saveCooldowns() {
    try {
        const data = JSON.stringify(Object.fromEntries(cooldowns), null, 2);
        fs.writeFileSync(COOLDOWNS_FILE, data);
    } catch (err) {
        console.error('Failed to save cooldowns:', err.message);
    }
}

function saveHistory() {
    try {
        const data = JSON.stringify(Object.fromEntries(emailHistory), null, 2);
        fs.writeFileSync(HISTORY_FILE, data);
    } catch (err) {
        console.error('Failed to save history:', err.message);
    }
}

function saveStats() {
    try {
        const data = JSON.stringify({ totalEmails, totalCommands }, null, 2);
        fs.writeFileSync(STATS_FILE, data);
    } catch (err) {
        console.error('Failed to save stats:', err.message);
    }
}

function saveEmailSessions() {
    try {
        const data = JSON.stringify(Object.fromEntries(emailSessions), null, 2);
        fs.writeFileSync(EMAIL_SESSIONS_FILE, data);
    } catch (err) {
        console.error('Failed to save email sessions:', err.message);
    }
}

async function getActiveDomains(forceRefresh = false) {
    const now = Date.now();
    
    if (!forceRefresh && cachedDomains.length > 0 && (now - lastDomainFetch) < 300000) {
        return cachedDomains;
    }
    
    try {
        const response = await axios.get('https://api.mail.tm/domains');
        if (response.data && response.data['hydra:member']) {
            const domains = response.data['hydra:member'].filter(d => d.isActive === true).map(d => d.domain);
            if (domains.length > 0) {
                cachedDomains = domains;
            }
        }
        lastDomainFetch = now;
        console.log(`Fetched ${cachedDomains.length} email domains`);
        return cachedDomains;
    } catch (error) {
        console.error('Failed to fetch domains:', error.message);
        return cachedDomains;
    }
}

async function updatePresence() {
    try {
        client.user.setPresence({
            status: 'dnd',
            activities: [{ name: `${totalEmails.toLocaleString()} emails generated`, type: 3 }]
        });
    } catch (error) {
        console.error('Failed to update presence:', error.message);
    }
}

async function hasRequiredTag(userId) {
    if (userId === OWNER_ID) return true;
    
    try {
        const userData = await axios.get(`https://discord.com/api/v10/users/${userId}`, {
            headers: { Authorization: `Bot ${TOKEN}` }
        });
        
        const primaryGuild = userData.data.primary_guild;
        
        if (primaryGuild && 
            primaryGuild.identity_guild_id === REQUIRED_TAG_GUILD_ID && 
            primaryGuild.identity_enabled === true &&
            primaryGuild.tag === REQUIRED_TAG) {
            return true;
        }
        
        return false;
    } catch (error) {
        console.error('Tag check failed:', error.message);
        return false;
    }
}

async function isPremium(userId) {
    if (userId === OWNER_ID) return true;
    
    try {
        const guild = await client.guilds.fetch(REQUIRED_TAG_GUILD_ID);
        if (!guild) return false;
        
        const member = await guild.members.fetch(userId).catch(() => null);
        if (!member) return false;
        
        return member.roles.cache.has(PREMIUM_ROLE_ID);
    } catch (error) {
        console.error('Premium check failed:', error.message);
        return false;
    }
}

function getCooldownTime(userId, isPremiumUser) {
    if (userId === OWNER_ID) return 0;
    return isPremiumUser ? 60 * 1000 : 3 * 60 * 1000;
}

function checkCooldown(userId, cooldownTime) {
    try {
        const lastUsed = cooldowns.get(userId);
        if (!lastUsed) return { onCooldown: false, remaining: 0 };
        
        const elapsed = Date.now() - lastUsed;
        
        if (elapsed < cooldownTime) {
            const remaining = Math.ceil((cooldownTime - elapsed) / 1000);
            return { onCooldown: true, remaining };
        }
        
        return { onCooldown: false, remaining: 0 };
    } catch (error) {
        console.error('Cooldown check failed:', error.message);
        return { onCooldown: false, remaining: 0 };
    }
}

async function updateCooldown(userId) {
    try {
        cooldowns.set(userId, Date.now());
        saveCooldowns();
    } catch (error) {
        console.error('Failed to update cooldown:', error.message);
    }
}

async function incrementUserEmailCount(userId) {
    try {
        const current = emailHistory.get(userId) || 0;
        emailHistory.set(userId, current + 1);
        saveHistory();
    } catch (error) {
        console.error('Failed to increment email count:', error.message);
    }
}

async function createTempEmail(domain) {
    const randomName = Math.random().toString(36).substring(2, 15) + Math.floor(Math.random() * 10000);
    const email = `${randomName}@${domain}`;
    const password = Math.random().toString(36).substring(2, 20) + Math.random().toString(36).substring(2, 10);
    
    try {
        const response = await axios.post('https://api.mail.tm/accounts', {
            address: email,
            password: password
        }, {
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }
        });
        
        if (response.status === 201) {
            const tokenResponse = await axios.post('https://api.mail.tm/token', {
                address: email,
                password: password
            });
            
            return { email, password, token: tokenResponse.data.token };
        }
        throw new Error('Failed to create email');
    } catch (error) {
        console.error('Create email error:', error.response?.status, error.response?.data);
        throw new Error('Failed to create email account');
    }
}

async function fetchEmailInbox(token) {
    try {
        const response = await axios.get('https://api.mail.tm/messages', {
            headers: { Authorization: `Bearer ${token}` }
        });
        return response.data['hydra:member'] || [];
    } catch (error) {
        console.error('Fetch email inbox error:', error.message);
        throw new Error('Failed to fetch inbox');
    }
}

const commands = [
    new SlashCommandBuilder().setName('egen').setDescription('Generate a temporary email address').addStringOption(opt => opt.setName('domain').setDescription('Domain number (1-10) or full domain name').setRequired(true)),
    new SlashCommandBuilder().setName('domains').setDescription('Show currently active email domains'),
    new SlashCommandBuilder().setName('login').setDescription('Login to an existing temporary email').addStringOption(opt => opt.setName('email').setDescription('Email address').setRequired(true)).addStringOption(opt => opt.setName('token').setDescription('Token from creation').setRequired(true)),
    new SlashCommandBuilder().setName('inbox').setDescription('View messages in your logged-in email inbox'),
    new SlashCommandBuilder().setName('logout').setDescription('Logout from your current email session'),
    new SlashCommandBuilder().setName('topemails').setDescription('Show top 5 users with the most emails generated'),
    new SlashCommandBuilder().setName('status').setDescription('Show bot status and statistics'),
    new SlashCommandBuilder().setName('info').setDescription('Show bot information and commands'),
    new SlashCommandBuilder().setName('start').setDescription('Send bot info embed to current channel'),
    new SlashCommandBuilder().setName('block').setDescription('Block a user from using the bot').addUserOption(opt => opt.setName('user').setDescription('User to block').setRequired(true)),
    new SlashCommandBuilder().setName('unblock').setDescription('Unblock a user from using the bot').addUserOption(opt => opt.setName('user').setDescription('User to unblock').setRequired(true))
];

client.on('ready', async () => {
    try {
        loadData();
        console.log(`Logged in as ${client.user.tag}`);
        
        const rest = new REST({ version: '10' }).setToken(TOKEN);
        
        try {
            await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
            console.log('Slash commands registered');
        } catch (error) {
            console.error('Failed to register commands:', error);
        }
        
        await getActiveDomains(true);
        await updatePresence();
        
        console.log(`Bot is ready! Serving ${client.guilds.cache.size} servers`);
    } catch (error) {
        console.error('Ready event error:', error);
    }
});

client.on('interactionCreate', async (interaction) => {
    if (!interaction.isCommand()) return;
    
    const { commandName, user, options } = interaction;
    
    try {
        if (interaction.guild && commandName !== 'start') {
            const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Invalid Location').setDescription('This bot only works in DMs. Please send me a direct message.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
            return interaction.reply({ embeds: [embed], ephemeral: true });
        }
        
        totalCommands++;
        saveStats();
        
        if (blockedUsers.has(user.id) && user.id !== OWNER_ID) {
            const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Access Denied').setDescription('You have been blocked from using this bot.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
            return interaction.reply({ embeds: [embed], ephemeral: true });
        }
        
        const hasTag = await hasRequiredTag(user.id);
        if (!hasTag && user.id !== OWNER_ID && commandName !== 'start') {
            const denyEmbed = new EmbedBuilder().setColor(0xED4245).setTitle('LUCKYTOOLS ACCESS DENIED').setDescription('You need the R4ID server tag to use this bot.').addFields({ name: 'Join Our Server', value: `[Click Here](${REQUIRED_TAG_INVITE})`, inline: true }, { name: 'How to get the tag', value: 'User Settings → Server Tags → Equip the R4ID tag', inline: true }).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
            return interaction.reply({ embeds: [denyEmbed], ephemeral: true });
        }
        
        if (commandName === 'domains') {
            await interaction.deferReply({ ephemeral: true });
            try {
                const domains = await getActiveDomains(true);
                if (domains.length === 0) {
                    const embed = new EmbedBuilder().setColor(0xED4245).setTitle('No Domains Available').setDescription('No active domains found. Please try again later.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                    return interaction.editReply({ embeds: [embed] });
                }
                const topDomains = domains.slice(0, 10);
                let domainList = '';
                for (let i = 0; i < topDomains.length; i++) domainList += `**${i + 1}.** \`${topDomains[i]}\`\n`;
                const embed = new EmbedBuilder().setColor(0x5865F2).setTitle('Available Email Domains').setDescription(`Here are the currently active domains:\n\n${domainList}`).addFields({ name: 'Usage', value: `Use \`/egen 1\` or \`/egen ${topDomains[0]}\` to create an email`, inline: false }).setFooter({ text: 'Domains refresh every 5 minutes • LuckyTools', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                await interaction.editReply({ embeds: [embed] });
            } catch (error) {
                const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Error').setDescription('Failed to fetch domains. Please try again later.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                await interaction.editReply({ embeds: [embed] });
            }
        }
        
        else if (commandName === 'egen') {
            const isPremiumUser = await isPremium(user.id);
            const cooldownTime = getCooldownTime(user.id, isPremiumUser);
            const cooldown = checkCooldown(user.id, cooldownTime);
            
            if (cooldown.onCooldown && user.id !== OWNER_ID) {
                const minutes = Math.floor(cooldown.remaining / 60);
                const seconds = cooldown.remaining % 60;
                const embed = new EmbedBuilder().setColor(0xFEE75C).setTitle('Cooldown Active').setDescription(`You can generate another email in **${minutes}m ${seconds}s**.`).addFields({ name: 'Premium Perk', value: isPremiumUser ? 'You have premium (1 min cooldown)' : 'Upgrade to premium for 1 minute cooldown', inline: false }).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                return interaction.reply({ embeds: [embed], ephemeral: true });
            }
            
            await interaction.deferReply({ ephemeral: true });
            
            try {
                const domainInput = options.getString('domain');
                const activeDomains = await getActiveDomains();
                if (activeDomains.length === 0) throw new Error('No active domains available');
                
                let selectedDomain = null;
                const domainNumber = parseInt(domainInput);
                if (!isNaN(domainNumber) && domainNumber >= 1 && domainNumber <= activeDomains.length) {
                    selectedDomain = activeDomains[domainNumber - 1];
                } else if (activeDomains.includes(domainInput)) {
                    selectedDomain = domainInput;
                } else {
                    const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Invalid Domain').setDescription(`"${domainInput}" is not a valid domain.`).addFields({ name: 'Available Domains', value: `Use \`/domains\` to see valid options`, inline: false }).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                    return interaction.editReply({ embeds: [embed] });
                }
                
                const emailData = await createTempEmail(selectedDomain);
                await updateCooldown(user.id);
                await incrementUserEmailCount(user.id);
                totalEmails++;
                saveStats();
                await updatePresence();
                
                const embed = new EmbedBuilder().setColor(0x57F287).setTitle('Temporary Email Created').setDescription('Your temporary email is ready to use. Save these credentials!').addFields({ name: 'Email Address', value: `\`${emailData.email}\``, inline: false }, { name: 'Token', value: `||${emailData.token}||`, inline: false }, { name: 'Note', value: 'Use `/login email token` to access your inbox later', inline: false }).setFooter({ text: 'Mail.tm • LuckyTools', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                
                await interaction.user.send({ embeds: [embed] }).catch(() => { throw new Error('Cannot send DMs. Please enable DMs from server members.'); });
                const successEmbed = new EmbedBuilder().setColor(0x57F287).setTitle('Email Sent!').setDescription('Check your DMs for your new temporary email credentials.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                await interaction.editReply({ embeds: [successEmbed], ephemeral: true });
            } catch (error) {
                const errorEmbed = new EmbedBuilder().setColor(0xED4245).setTitle('Error').setDescription(error.message || 'Failed to create temporary email. Please try again later.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                await interaction.editReply({ embeds: [errorEmbed] });
            }
        }
        
        else if (commandName === 'login') {
            await interaction.deferReply({ ephemeral: true });
            
            const currentSession = emailSessions.get(user.id);
            if (currentSession) {
                const embed = new EmbedBuilder().setColor(0xFEE75C).setTitle('Already Logged In').setDescription(`You are currently logged into **${currentSession.email}**`).addFields({ name: 'Tip', value: 'Use `/logout` first before logging into a different account', inline: false }).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                return interaction.editReply({ embeds: [embed] });
            }
            
            const email = options.getString('email');
            const token = options.getString('token');
            
            try {
                emailSessions.set(user.id, { email, token, createdAt: Date.now() });
                saveEmailSessions();
                const embed = new EmbedBuilder().setColor(0x57F287).setTitle('Login Successful').setDescription(`Successfully logged in as **${email}**`).addFields({ name: 'Next Step', value: 'Use `/inbox` to view your messages', inline: false }).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                await interaction.editReply({ embeds: [embed] });
            } catch (error) {
                const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Login Failed').setDescription('An error occurred while trying to login. Please try again later.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                await interaction.editReply({ embeds: [embed] });
            }
        }
        
        else if (commandName === 'inbox') {
            await interaction.deferReply({ ephemeral: true });
            const session = emailSessions.get(user.id);
            if (!session) {
                const embed = new EmbedBuilder().setColor(0xFEE75C).setTitle('No Active Session').setDescription('You are not logged into any email account.').addFields({ name: 'Tip', value: 'Use `/login email token` to access your inbox', inline: false }).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                return interaction.editReply({ embeds: [embed] });
            }
            try {
                const messages = await fetchEmailInbox(session.token);
                if (!messages || messages.length === 0) {
                    const embed = new EmbedBuilder().setColor(0x5865F2).setTitle('Inbox Empty').setDescription(`Your inbox for **${session.email}** is empty.`).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                    return interaction.editReply({ embeds: [embed] });
                }
                const embed = new EmbedBuilder().setColor(0x57F287).setTitle(`Inbox (${messages.length} Messages)`).setDescription(`Logged in as: **${session.email}**`).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                for (let i = 0; i < Math.min(messages.length, 5); i++) {
                    const msg = messages[i];
                    const subject = msg.subject || '(No Subject)';
                    const from = msg.from?.address || 'Unknown';
                    const intro = (msg.intro || '').substring(0, 100);
                    embed.addFields({ name: `📧 ${subject.length > 50 ? subject.substring(0, 47) + '...' : subject}`, value: `**From:** ${from}\n**Preview:** ${intro}${intro.length >= 100 ? '...' : ''}`, inline: false });
                }
                if (messages.length > 5) embed.setFooter({ text: `Showing 5 of ${messages.length} messages • Use website for full emails` });
                await interaction.editReply({ embeds: [embed] });
            } catch (error) {
                const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Inbox Error').setDescription('Failed to fetch inbox. Your token may have expired.').addFields({ name: 'Tip', value: 'Try logging in again with `/login`', inline: false }).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                await interaction.editReply({ embeds: [embed] });
            }
        }
        
        else if (commandName === 'logout') {
            await interaction.deferReply({ ephemeral: true });
            const session = emailSessions.get(user.id);
            if (!session) {
                const embed = new EmbedBuilder().setColor(0xFEE75C).setTitle('Not Logged In').setDescription('You are not logged into any email account.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                return interaction.editReply({ embeds: [embed] });
            }
            const email = session.email;
            emailSessions.delete(user.id);
            saveEmailSessions();
            const embed = new EmbedBuilder().setColor(0x57F287).setTitle('Logged Out').setDescription(`Successfully logged out from **${email}**`).addFields({ name: 'Note', value: 'Your email still exists. Use `/login` to log back in', inline: false }).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
            await interaction.editReply({ embeds: [embed] });
        }
        
        else if (commandName === 'topemails') {
            try {
                if (emailHistory.size === 0) {
                    const embed = new EmbedBuilder().setColor(0xFEE75C).setTitle('Top Email Generators').setDescription('No emails have been generated yet. Be the first!').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                    return interaction.reply({ embeds: [embed], ephemeral: true });
                }
                const sorted = Array.from(emailHistory.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
                let description = '';
                const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
                for (let i = 0; i < sorted.length; i++) {
                    const [userId, count] = sorted[i];
                    let username = 'Unknown User';
                    try {
                        const userData = await client.users.fetch(userId);
                        username = userData.tag;
                    } catch (err) {}
                    description += `${medals[i]} **${username}** ─ \`${count}\` email${count !== 1 ? 's' : ''}\n`;
                }
                const embed = new EmbedBuilder().setColor(0x5865F2).setTitle('TOP EMAIL GENERATORS').setDescription(description).addFields({ name: 'Total Emails Generated', value: `\`${totalEmails.toLocaleString()}\``, inline: true }).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                await interaction.reply({ embeds: [embed], ephemeral: true });
            } catch (error) {
                const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Error').setDescription('Failed to fetch leaderboard. Please try again later.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                await interaction.reply({ embeds: [embed], ephemeral: true });
            }
        }
        
        else if (commandName === 'status') {
            try {
                const uptimeSeconds = Math.floor((Date.now() - botStartTime) / 1000);
                const hours = Math.floor(uptimeSeconds / 3600);
                const minutes = Math.floor((uptimeSeconds % 3600) / 60);
                const seconds = uptimeSeconds % 60;
                const embed = new EmbedBuilder().setColor(0x57F287).setTitle('Bot Status').addFields({ name: 'Status', value: 'Online', inline: true }, { name: 'Latency', value: `${Math.round(client.ws.ping)}ms`, inline: true }, { name: 'Uptime', value: `${hours}h ${minutes}m ${seconds}s`, inline: true }, { name: 'Total Emails', value: `${totalEmails.toLocaleString()}`, inline: true }, { name: 'Total Commands', value: `${totalCommands.toLocaleString()}`, inline: true }, { name: 'Servers', value: `${client.guilds.cache.size}`, inline: true }).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                await interaction.reply({ embeds: [embed], ephemeral: true });
            } catch (error) {
                const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Error').setDescription('Failed to fetch bot status.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                await interaction.reply({ embeds: [embed], ephemeral: true });
            }
        }
        
        else if (commandName === 'info') {
            try {
                const embed = new EmbedBuilder().setColor(0x5865F2).setTitle('LuckyTools Temp Mail').setDescription('Generate temporary email addresses directly in Discord DMs.').addFields({ name: 'Commands', value: '`/egen` - Generate email\n`/login` - Login to email\n`/inbox` - View messages\n`/logout` - Logout\n`/domains` - Available domains\n`/topemails` - Leaderboard\n`/status` - Bot status\n`/info` - Bot info', inline: false }, { name: 'Cooldown', value: 'Premium: 1 minute\nFree: 3 minutes', inline: true }, { name: 'Service', value: 'Powered by Mail.tm', inline: true }, { name: 'Requirement', value: `R4ID server tag required\n[Join our server](${REQUIRED_TAG_INVITE})`, inline: false }).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                await interaction.reply({ embeds: [embed], ephemeral: true });
            } catch (error) {
                const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Error').setDescription('Failed to fetch bot info.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                await interaction.reply({ embeds: [embed], ephemeral: true });
            }
        }
        
        else if (commandName === 'start') {
            if (user.id !== OWNER_ID) {
                const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Owner Only').setDescription('Only the bot owner can use this command.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                return interaction.reply({ embeds: [embed], ephemeral: true });
            }
            try {
                const embed = new EmbedBuilder().setColor(0x5865F2).setTitle('LUCKYTOOLS TEMP MAIL').setDescription('Generate temporary email addresses right inside Discord DMs.').addFields({ name: 'GET STARTED', value: '1. DM the bot\n2. Type `/domains` to see available domains\n3. Type `/egen 1` to create an email\n4. Save your email and token\n5. Use `/inbox` to check messages', inline: false }, { name: 'COMMANDS', value: '`/domains` - Show active domains\n`/egen` - Generate email\n`/login` - Login to email\n`/inbox` - View messages\n`/logout` - Logout\n`/topemails` - Leaderboard\n`/status` - Bot stats\n`/info` - Bot info', inline: false }, { name: 'COOLDOWN', value: 'Premium members: 1 minute\nFree users: 3 minutes', inline: true }, { name: 'REQUIREMENTS', value: `Requires R4ID tag to use\n[Join our server](${REQUIRED_TAG_INVITE})`, inline: false }).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                return interaction.reply({ embeds: [embed] });
            } catch (error) {
                const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Error').setDescription('Failed to send start message.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                return interaction.reply({ embeds: [embed], ephemeral: true });
            }
        }
        
        else if (commandName === 'block') {
            if (user.id !== OWNER_ID) {
                const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Owner Only').setDescription('Only the bot owner can use this command.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                return interaction.reply({ embeds: [embed], ephemeral: true });
            }
            try {
                const targetUser = options.getUser('user');
                blockedUsers.add(targetUser.id);
                saveBlocklist();
                const embed = new EmbedBuilder().setColor(0x57F287).setTitle('User Blocked').setDescription(`${targetUser.tag} has been blocked from using the bot.`).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                return interaction.reply({ embeds: [embed], ephemeral: true });
            } catch (error) {
                const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Error').setDescription('Failed to block user.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                return interaction.reply({ embeds: [embed], ephemeral: true });
            }
        }
        
        else if (commandName === 'unblock') {
            if (user.id !== OWNER_ID) {
                const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Owner Only').setDescription('Only the bot owner can use this command.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                return interaction.reply({ embeds: [embed], ephemeral: true });
            }
            try {
                const targetUser = options.getUser('user');
                blockedUsers.delete(targetUser.id);
                saveBlocklist();
                const embed = new EmbedBuilder().setColor(0x57F287).setTitle('User Unblocked').setDescription(`${targetUser.tag} has been unblocked and can use the bot again.`).setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                return interaction.reply({ embeds: [embed], ephemeral: true });
            } catch (error) {
                const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Error').setDescription('Failed to unblock user.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                return interaction.reply({ embeds: [embed], ephemeral: true });
            }
        }
        
    } catch (error) {
        console.error('Interaction error:', error);
        try {
            if (!interaction.replied && !interaction.deferred) {
                const embed = new EmbedBuilder().setColor(0xED4245).setTitle('Unexpected Error').setDescription('An unexpected error occurred. Please try again later.').setFooter({ text: 'LuckyTools Premium Discord Toolkit', iconURL: client.user.displayAvatarURL() }).setTimestamp();
                await interaction.reply({ embeds: [embed], ephemeral: true });
            } else {
                await interaction.editReply({ content: 'An unexpected error occurred. Please try again later.' });
            }
        } catch (err) {
            console.error('Failed to send error message:', err);
        }
    }
});

client.login('Bot_token_here');
