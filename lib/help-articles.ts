import type { HelpArticle } from './help.ts'

// Help Center articles. Keep labels in **bold** identical to the buttons and pages they name, and update an
// article in the same change as the workflow it describes.
export const helpArticles: HelpArticle[] = [
  {
    slug: 'getting-started',
    title: 'Getting started',
    summary: 'Set up your organization and run your first game, step by step.',
    category: 'start',
    audience: ['organizer'],
    keywords: ['quick start', 'setup', 'first steps', 'onboarding', 'checklist', 'guided setup', 'overview'],
    sections: [
      {
        id: 'how-it-fits',
        title: 'How Shotclock fits together',
        blocks: [
          { type: 'p', text: 'Your organization runs one or more leagues. Each league has seasons, and each season has divisions, such as Open or Under 14. Teams register in a division, and they play games and earn standings within it.' },
          {
            type: 'list',
            items: [
              '**Organizer app**: set up leagues, schedule games, invite officials and record results.',
              '**Scorekeeping**: the console officials use on a tablet or phone during games.',
              '**Public website**: published leagues show schedules, results and standings to families and fans.',
            ],
          },
        ],
      },
      {
        id: 'guided-setup',
        title: 'Guided setup',
        blocks: [
          { type: 'p', text: 'A new organization starts on **Setup** in the sidebar. It lists eight steps and remembers where you stopped. A step that isn’t available yet says what to finish first.' },
          {
            type: 'steps',
            items: [
              '**Organization**: confirm your organization’s name.',
              '**League**: create the league. Game times use your time zone.',
              '**Season**: add the season. Every season starts with an Open division.',
              '**Divisions**: keep Open, or add divisions for age groups.',
              '**Venues**: add the courts where games are played.',
              '**Teams**: register at least two teams in a division.',
              '**Schedule**: generate the round robin and any playoffs.',
              '**Officials**: invite scorekeepers, statisticians or timekeepers.',
            ],
          },
          { type: 'tip', text: 'You can skip setup and resume it later from Overview.' },
        ],
      },
      {
        id: 'first-game-day',
        title: 'Run your first game day',
        blocks: [
          {
            type: 'steps',
            items: [
              'Check each team’s roster in **Teams & rosters**.',
              'Make sure every official has accepted their invitation and can sign in.',
              'Before tipoff, the scorer opens **Scorekeeping**, chooses the game and selects **Start game**.',
              'Plays are recorded as they happen. They stay on the tablet if the connection drops.',
              'After the last period, the scorer selects **Finish game**. Standings and statistics update straight away.',
            ],
          },
          { type: 'tip', text: 'Read the game-day checklist with your officials before the first live game.' },
        ],
      },
      {
        id: 'where',
        title: 'Where to find things',
        blocks: [
          {
            type: 'list',
            items: [
              '**League**: leagues, seasons, divisions, teams and rosters, and venues.',
              '**Games & results**: games, game officials, standings and player statistics.',
              '**Organization**: staff, player consent and the activity log, for owners and admins.',
              '**Scorekeeping**, at the bottom of the sidebar, opens the game console.',
              'The league and season you work on are chosen in the page header.',
            ],
          },
        ],
      },
    ],
    actions: [
      { href: '/', label: 'Go to Overview' },
      { href: '/help/game-day', label: 'Game-day checklist' },
    ],
  },
  {
    slug: 'leagues-and-seasons',
    title: 'Leagues, seasons and divisions',
    summary: 'Create leagues, move seasons from draft to completed and organize divisions by age.',
    category: 'league',
    audience: ['organizer'],
    keywords: ['league', 'season', 'division', 'age group', 'time zone', 'game format', 'periods', 'archive', 'restore', 'delete', 'draft', 'active', 'completed'],
    sections: [
      {
        id: 'leagues',
        title: 'Leagues',
        blocks: [
          { type: 'p', text: 'Create a league with **Create league** on the Leagues page. Its game times use your time zone. If games are played in another time zone, change it with **Edit league**.' },
          { type: 'p', text: 'The league’s game format sets the number of periods, period and overtime length and the team foul bonus. Change it with **Edit league**. Officials see the format before they start each game.' },
        ],
      },
      {
        id: 'seasons',
        title: 'Seasons',
        blocks: [
          {
            type: 'list',
            items: [
              '**Draft**: set up divisions, teams, rosters and the schedule.',
              '**Active**: record results and score games live. Standings update as results come in.',
              '**Completed**: every game has a final score. You can still correct a score when no later playoff game depends on it.',
            ],
          },
          { type: 'p', text: 'An active season can go back to draft while it has no results.' },
        ],
      },
      {
        id: 'divisions',
        title: 'Divisions and age limits',
        blocks: [
          { type: 'p', text: 'Every new season starts with an **Open** division without an age limit. Add divisions for age groups on the Divisions page.' },
          { type: 'p', text: 'A minimum age includes players of that age. A maximum age excludes them, so an Under 14 division has a maximum age of 14. Ages are checked on the season’s start date.' },
        ],
      },
      {
        id: 'archive',
        title: 'Archive, restore and delete',
        blocks: [
          { type: 'p', text: 'Leagues and seasons with results can be archived. Archived records are read-only and hidden from the public website until you restore them. Records without results can be deleted after you type their name to confirm.' },
        ],
      },
    ],
    actions: [
      { href: '/manage/leagues', label: 'Go to Leagues' },
      { href: '/manage/seasons', label: 'Go to Seasons' },
      { href: '/manage/divisions', label: 'Go to Divisions' },
    ],
  },
  {
    slug: 'teams-and-rosters',
    title: 'Teams, players and rosters',
    summary: 'Register teams in divisions, add players and import whole rosters from a spreadsheet.',
    category: 'league',
    audience: ['organizer'],
    keywords: ['team', 'roster', 'player', 'jersey', 'import', 'excel', 'csv', 'spreadsheet', 'template', 'birth date', 'register', 'duplicate'],
    sections: [
      {
        id: 'register',
        title: 'Register teams',
        blocks: [
          { type: 'p', text: 'In **Teams & rosters**, select **Register team** to add a team to a division of the selected season. A club that plays in two divisions is registered in each one.' },
          { type: 'p', text: 'In a draft season, a registration can move to another division when its players are eligible and no games depend on it.' },
        ],
      },
      {
        id: 'players',
        title: 'Add players',
        blocks: [
          {
            type: 'steps',
            items: [
              'Open the team’s actions and choose its roster.',
              'Select **Add player** and enter their details, including the birth date used for age checks.',
              'Check any possible-duplicate warning before saving.',
            ],
          },
          { type: 'tip', text: 'Jersey numbers must be unique within a roster, and a player can be on only one team in a season.' },
        ],
      },
      {
        id: 'import',
        title: 'Import rosters from a spreadsheet',
        blocks: [
          {
            type: 'steps',
            items: [
              'Select **Import rosters** in Teams & rosters for the whole season, or **Import players** on one team.',
              'Start from the CSV or Excel template. Use one header row, first and last names and a date of birth written as YYYY-MM-DD. A season import also needs team and division.',
              'Upload the file, up to 5 MB and 1,000 players, choose the sheet and check how its columns are matched.',
              'Correct or exclude rows with problems, and decide what to do with players who already exist.',
              'Review the totals and confirm. The whole batch is saved together.',
            ],
          },
          { type: 'warning', text: 'Register the teams before importing. If a workbook uses formulas, paste the values only before uploading.' },
        ],
      },
    ],
    actions: [{ href: '/manage/teams', label: 'Go to Teams & rosters' }],
  },
  {
    slug: 'venues-and-schedules',
    title: 'Venues and schedules',
    summary: 'Add courts, generate a round robin with playoffs or schedule games one at a time.',
    category: 'games',
    audience: ['organizer'],
    keywords: ['schedule', 'venue', 'court', 'round robin', 'playoffs', 'bracket', 'calendar', 'fixtures', 'reschedule', 'conflict', 'generate', 'blackout'],
    sections: [
      {
        id: 'venues',
        title: 'Venues',
        blocks: [{ type: 'p', text: 'Add each court on the **Venues** page with **Add venue**. Schedules use venues to avoid booking a court twice.' }],
      },
      {
        id: 'generate',
        title: 'Generate a schedule',
        blocks: [
          {
            type: 'steps',
            items: [
              'On **Games**, select **Generate schedule**.',
              'Choose the dates, weekly time windows, venues, game length and a single or double round robin.',
              'Set the pacing, games per team per day, court changeover time, blackout dates and dates when a team can’t play.',
              'Add playoffs for the top four or eight teams and a third-place game if you need them.',
              'Preview the schedule. Drag games to other days and place anything listed under Not scheduled.',
              'Save. Playoff pairings fill in from the final standings.',
            ],
          },
          { type: 'tip', text: 'A division needs at least two teams. Divisions with two or three teams get a round robin only.' },
        ],
      },
      {
        id: 'manual',
        title: 'Schedule or change one game',
        blocks: [
          { type: 'p', text: 'Use the Games page to add a game or change its date, time, venue or length. Shotclock checks the venue and both teams for overlapping games before saving and keeps a schedule history for each game.' },
        ],
      },
      {
        id: 'views',
        title: 'List, calendar and bracket views',
        blocks: [{ type: 'p', text: 'Switch the Games page between **List**, **Week**, **Month** and **Bracket**. Times use the league’s time zone.' }],
      },
    ],
    actions: [
      { href: '/manage/venues', label: 'Go to Venues' },
      { href: '/manage/games', label: 'Go to Games' },
    ],
  },
  {
    slug: 'officials-and-staff',
    title: 'Game officials and staff',
    summary: 'Invite scorekeepers, statisticians, timekeepers and organization admins, and control what each can do.',
    category: 'league',
    audience: ['organizer'],
    keywords: ['official', 'scorekeeper', 'statistician', 'timekeeper', 'staff', 'admin', 'invite', 'invitation', 'role', 'permission', 'access', 'activity'],
    sections: [
      {
        id: 'roles',
        title: 'Who can do what',
        blocks: [
          {
            type: 'list',
            items: [
              '**Owner**: everything, including staff, publishing and permanent deletion.',
              '**Organization admin**: manages leagues, schedules, results and officials, and can score games.',
              '**Scorekeeper**: starts, scores, corrects and finishes games, and can run the clocks and venue displays.',
              '**Statistician**: starts, scores, corrects and finishes games, but doesn’t run the clocks.',
              '**Timekeeper**: runs the game and shot clocks, timeouts, possession and the buzzer, without player statistics.',
            ],
          },
        ],
      },
      {
        id: 'invite-officials',
        title: 'Invite game officials',
        blocks: [
          {
            type: 'steps',
            items: [
              'Choose the league in the header, then open **Game officials**.',
              'Select **Invite official** and enter their email address and role.',
              'They receive a link that works for seven days. New users create their account from it.',
              'Change a role or remove access at any time. Removing someone during a game releases their device straight away.',
            ],
          },
          { type: 'tip', text: 'Each person has one role in a league.' },
        ],
      },
      {
        id: 'staff',
        title: 'Organization admins',
        blocks: [
          { type: 'p', text: 'Owners invite admins on the **Staff** page with **Invite admin**. Only the owner can invite or remove staff, rename the organization, publish leagues or delete records permanently.' },
        ],
      },
      {
        id: 'activity',
        title: 'Activity log',
        blocks: [{ type: 'p', text: '**Activity** lists changes in your organization, such as results, imports, exports and staff changes, with who made them and when.' }],
      },
    ],
    actions: [{ href: '/manage/officials', label: 'Go to Game officials' }],
  },
  {
    slug: 'scorekeeping',
    title: 'Scorekeeper guide',
    summary: 'Start a game, record plays, handle timeouts and periods, and finish with the final score.',
    category: 'gameday',
    audience: ['scorekeeper', 'organizer'],
    keywords: ['score', 'scorekeeper', 'statistician', 'live', 'console', 'plays', 'foul', 'timeout', 'period', 'quarter', 'overtime', 'finish', 'undo', 'correction', 'played', 'dnp', 'substitution', 'sub in', 'bench', 'lineup', 'starting five', 'take over', 'offline'],
    sections: [
      {
        id: 'quick',
        title: 'Quick reference',
        blocks: [
          {
            type: 'list',
            items: [
              'Tap **Sub in** for the five players on the court. Only they can be given stats.',
              'Tap **+1**, **+2**, **+3** or **Foul** on the player’s row.',
              'For a rebound, assist, steal, block or turnover, tap the player’s name first.',
              'Each team has its own **Timeout** button.',
              '**Undo** removes the latest play. **All plays** changes or removes any other.',
              'Four fouls show a warning. At five, the player is out.',
              'End each period with the button under the scoreboard, then review and confirm.',
              'The status at the top shows whether every change has reached Shotclock.',
            ],
          },
        ],
      },
      {
        id: 'before',
        title: 'Before tipoff',
        blocks: [
          {
            type: 'steps',
            items: [
              'Sign in on the tablet or phone you’ll use for the whole game and open **Scorekeeping**.',
              'Find the game under today’s games, or search by team.',
              'Check both rosters and the game format on the setup screen. The format comes from the league. Select **Change** to adjust it for this game.',
              'Choose **Statistics only**, or **Game + shot clock** when the clocks are run in Shotclock, then select **Start game**.',
            ],
          },
          { type: 'tip', text: 'Starting a game scheduled for another day asks you to confirm first.' },
        ],
      },
      {
        id: 'plays',
        title: 'Record plays',
        blocks: [
          { type: 'p', text: 'Each player on the court has **+1**, **+2**, **+3** and **Foul**. One tap records the play. Tap the player’s name to see their totals and record a rebound, assist, steal, block or turnover. On a phone, switch teams with the tabs above the players.' },
          { type: 'p', text: 'A player with five personal fouls has fouled out, and their play buttons are disabled. Undoing one of those fouls makes them available again.' },
        ],
      },
      {
        id: 'substitutions',
        title: 'Starting five and substitutions',
        blocks: [
          { type: 'p', text: 'Everyone starts on the **Bench**. Tap **Sub in** for each player who starts, up to five per team. During the game, tap **Sub in** on the player coming on, then tap who comes out. It works offline.' },
          { type: 'p', text: 'Players on the bench can’t be given stats. If you missed a substitution, make it first, then record the play. To give a play to someone who has already come out, record it on a player on the court and change the player in **All plays**.' },
          { type: 'tip', text: 'The lineup is kept on the scoring device. After taking over on another device, choose the players on the court again.' },
        ],
      },
      {
        id: 'participation',
        title: 'Who played',
        blocks: [
          { type: 'p', text: 'Anyone with a recorded play counts as having played. When you finish the game, anyone else who was on the court is already ticked. Check the list and change it if needed. They get a game played with no statistics. Everyone left unticked is listed as **Did not play**.' },
        ],
      },
      {
        id: 'timeouts',
        title: 'Timeouts',
        blocks: [
          { type: 'p', text: 'Use the team’s **Timeout** button. When you also run the clock on this device, it starts the countdown and charges the team together. With a separate timekeeper, it sends a request that the timekeeper confirms or declines. A pending request doesn’t use a timeout.' },
          { type: 'p', text: 'The clocks show on this screen only when this device runs them. To run them, open **Scorekeeping**, find the game and select **Clock control**.' },
        ],
      },
      {
        id: 'periods',
        title: 'End a period',
        blocks: [
          {
            type: 'steps',
            items: [
              'Wait until the period is over and every change has synced.',
              'Select the end-of-period button under the scoreboard, such as **End quarter**.',
              'Check the period points and team fouls, then confirm. Team fouls reset for the next period.',
            ],
          },
          { type: 'tip', text: 'A tie at the end of regulation or overtime leads to another overtime. Overtime keeps the team fouls from the last regulation period.' },
        ],
      },
      {
        id: 'mistakes',
        title: 'Fix mistakes',
        blocks: [
          { type: 'p', text: '**Undo** removes your latest play. For an earlier one, select **All plays** and tap the play. Change its team, player, statistic or period, or select **Remove play**. Every change stays in the history with who made it. Changing an earlier play needs a connection.' },
        ],
      },
      {
        id: 'finish',
        title: 'Finish the game',
        blocks: [
          { type: 'p', text: 'After the last period, select **Finish game**. Check the totals and who played, then confirm. The final score updates standings and statistics, and the best player is named from the winning team.' },
          { type: 'p', text: 'To change a finished game, an owner or admin selects **Reopen live scoring** on the Games page.' },
        ],
      },
      {
        id: 'devices',
        title: 'Change devices or take over',
        blocks: [
          { type: 'p', text: 'Only one device scores a game. To continue on another device, open the game there and select **Take over scoring**. Changes not yet sent from the old device stay on it until it takes over again.' },
          { type: 'p', text: '**Cancel game** returns a game started by mistake to scheduled. Once plays are recorded, only the organizer can cancel it, and its plays are deleted.' },
        ],
      },
      {
        id: 'offline',
        title: 'If the internet drops',
        blocks: [
          { type: 'p', text: 'Keep scoring. Plays are kept on the device and sent when the connection returns. The status shows **Offline** with the number of changes waiting.' },
          {
            type: 'list',
            items: [
              'Don’t sign out, close the browser or clear its data until the status shows **Server confirmed**.',
              'Ending a period and finishing the game wait until you’re back online.',
              'If the page closes, reopen the same game on the same device. Waiting changes are sent once it reconnects.',
            ],
          },
        ],
      },
    ],
    actions: [{ href: '/scorekeeping', label: 'Open Scorekeeping' }],
  },
  {
    slug: 'clock-control',
    title: 'Timekeeper guide',
    summary: 'Run the game clock, shot clock, timeouts, possession and horns from the clock console.',
    category: 'gameday',
    audience: ['timekeeper', 'scorekeeper'],
    keywords: ['clock', 'timekeeper', 'shot clock', 'game clock', 'buzzer', 'horn', 'timeout', 'possession', 'keyboard', 'shortcuts', 'sound', 'adjust time'],
    sections: [
      {
        id: 'quick',
        title: 'Keyboard shortcuts',
        blocks: [
          {
            type: 'keys',
            items: [
              ['Space', 'Start or pause the clocks'],
              ['F', 'Full shot clock reset'],
              ['R', 'Short shot clock reset'],
              ['S', 'Hold or resume the shot clock'],
              ['T', 'Start a timeout'],
              ['B', 'Buzzer (after enabling sound)'],
              ['← →', 'Possession to the home or away team'],
            ],
          },
          { type: 'p', text: 'Shortcuts work with a keyboard while no dialog is open. Each key is also shown on its button.' },
        ],
      },
      {
        id: 'setup',
        title: 'Before tipoff',
        blocks: [
          {
            type: 'steps',
            items: [
              'The scorer starts the game with **Game + shot clock**.',
              'Open **Scorekeeping**, find the game and select **Clock control**.',
              'Select **Claim clock control**.',
              'Select **Enable sound** so this device plays the horns.',
              'Check that the venue display shows the clocks.',
            ],
          },
        ],
      },
      {
        id: 'clocks',
        title: 'Game clock and shot clock',
        blocks: [
          {
            type: 'list',
            items: [
              '**Start** and **Pause** run the game and shot clocks together. A shot clock expiry leaves game time running.',
              'Use the full or short reset for a new possession. **Hold shot** freezes the shot clock without stopping game time, and **Resume shot** restarts it on the inbound.',
              'To correct the game time, pause and choose **Adjust time**.',
            ],
          },
        ],
      },
      {
        id: 'timeouts',
        title: 'Timeouts',
        blocks: [
          { type: 'p', text: '**Timeout** pauses play and starts the countdown. When the scorer requests a timeout, confirm or decline it on this screen. Play stays paused after the countdown until you start the clock again.' },
        ],
      },
      {
        id: 'horns',
        title: 'Horns and sound',
        blocks: [
          { type: 'p', text: 'This device plays a long horn at the end of a period or timeout and when you press **Buzzer**, and a shorter buzzer when the shot clock expires. Spectator screens stay silent.' },
          { type: 'tip', text: 'If the tablet locks and the browser pauses audio, select **Enable sound** again.' },
        ],
      },
      {
        id: 'control',
        title: 'Hand over or recover control',
        blocks: [
          { type: 'p', text: '**Release control** lets another device claim the clocks. Taking over from another device asks you to confirm.' },
          { type: 'p', text: 'If this device loses its connection while a clock runs, spectator screens stop at the last confirmed time and show **Clock offline**. Check the time when you reconnect and adjust it if needed.' },
          { type: 'tip', text: 'Keep the venue clock or a stopwatch ready as a backup for power, connection or sound problems.' },
        ],
      },
    ],
    actions: [{ href: '/scorekeeping', label: 'Open Scorekeeping' }],
  },
  {
    slug: 'venue-displays',
    title: 'Venue scoreboard and displays',
    summary: 'Show the live scoreboard on a TV or projector at the venue.',
    category: 'gameday',
    audience: ['scorekeeper', 'timekeeper', 'organizer'],
    keywords: ['display', 'scoreboard', 'tv', 'projector', 'qr', 'pair', 'pairing', 'spectator', 'fullscreen', 'screen'],
    sections: [
      {
        id: 'pair',
        title: 'Pair a display',
        blocks: [
          {
            type: 'steps',
            items: [
              'During a live game, select **Share display** in the console.',
              'Select **Create pairing link**.',
              'On the TV or projector, open the link or scan the QR code within 10 minutes.',
              'The display shows this game’s scoreboard for up to 12 hours. Revoke it from the same dialog.',
            ],
          },
          { type: 'tip', text: 'Each display needs its own link. Pairing doesn’t publish the league.' },
        ],
      },
      {
        id: 'public',
        title: 'Published leagues',
        blocks: [{ type: 'p', text: 'For a published league, the game page on the public website also links to the fullscreen scoreboard.' }],
      },
      {
        id: 'shows',
        title: 'What spectators see',
        blocks: [
          { type: 'p', text: 'Scores, team fouls and bonus, timeouts used, the period, possession and both clocks. Players appear by jersey number with their fouls and points, without names.' },
        ],
      },
      {
        id: 'check',
        title: 'Before tipoff',
        blocks: [
          {
            type: 'list',
            items: [
              'Check that the clocks move on the display.',
              'Stop the screen from sleeping and keep its browser open.',
              '**Clock offline** on the display means the timekeeper’s device has lost its connection.',
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'results-and-reports',
    title: 'Results, standings and reports',
    summary: 'Enter scores and forfeits, correct results, read standings and export or print reports.',
    category: 'games',
    audience: ['organizer'],
    keywords: ['result', 'score', 'forfeit', 'standings', 'tiebreaker', 'statistics', 'export', 'excel', 'csv', 'print', 'pdf', 'scoresheet', 'report', 'reopen', 'correct'],
    sections: [
      {
        id: 'results',
        title: 'Enter a result without live scoring',
        blocks: [
          { type: 'p', text: 'On **Games**, use **Record score** for a final score or **Forfeit** to choose the team that didn’t play. A forfeit counts as a 20–0 win. Results entered this way show team scores without player statistics.' },
        ],
      },
      {
        id: 'correct',
        title: 'Correct a result',
        blocks: [
          { type: 'p', text: 'Correct a score from the game’s actions. A live-scored game is reopened first with **Reopen live scoring**, which removes it from standings until it’s finished again. A correction is blocked when a later playoff game already depends on the result.' },
        ],
      },
      {
        id: 'standings',
        title: 'Standings',
        blocks: [
          { type: 'p', text: 'Standings come from final preliminary games in each division. Teams are ranked by wins, then by head-to-head results, then by point difference.' },
        ],
      },
      {
        id: 'exports',
        title: 'Exports and printing',
        blocks: [
          { type: 'p', text: 'Use **Export** on Games, Standings and Player statistics for Excel, CSV or a printable page. **Internal** includes everything you can see. **Shareable** includes only what may be published, so it needs a published league and players’ permission for their details.' },
        ],
      },
      {
        id: 'scoresheets',
        title: 'Scoresheets and game reports',
        blocks: [
          { type: 'p', text: 'A game’s actions offer **Print scoresheet** before tipoff and a final report afterwards. Keep a printed scoresheet at the scorer’s table as a backup.' },
        ],
      },
    ],
    actions: [
      { href: '/manage/games', label: 'Go to Games' },
      { href: '/manage/standings', label: 'Go to Standings' },
    ],
  },
  {
    slug: 'website-and-privacy',
    title: 'Public website and player privacy',
    summary: 'Publish a league, control which player details appear publicly and handle privacy requests.',
    category: 'privacy',
    audience: ['organizer'],
    keywords: ['website', 'publish', 'public', 'privacy', 'consent', 'permission', 'guardian', 'parent', 'minor', 'request', 'delete', 'terms'],
    sections: [
      {
        id: 'publish',
        title: 'Publish a league',
        blocks: [
          { type: 'p', text: 'Owners choose **Website settings** in a league’s actions to show it on the public website and set its web address. Active and completed seasons are public. Draft and archived seasons aren’t.' },
        ],
      },
      {
        id: 'consent',
        title: 'Player consent',
        blocks: [
          { type: 'p', text: 'Players start hidden. Teams and scores are public, but a player’s details appear only after you record permission in **Player consent** with **Record publication consent**.' },
          {
            type: 'list',
            items: [
              'Record who gave permission, the evidence reference and the dates it covers.',
              'Minors, and players whose age is unknown, need a parent or guardian’s permission.',
              'Don’t upload identity documents to Shotclock. Keep them where your organization normally stores them.',
              'When permission is withdrawn, the player is hidden straight away. Copies already printed or shared can’t be recalled.',
            ],
          },
        ],
      },
      {
        id: 'requests',
        title: 'Privacy requests',
        blocks: [
          { type: 'p', text: 'Open **My privacy requests** from Account settings to ask for access, correction, withdrawal or deletion. Owners and admins can relay a request for a player. Identity and authority are checked before anything changes.' },
        ],
      },
      {
        id: 'terms',
        title: 'Terms and notices',
        blocks: [{ type: 'p', text: 'Everyone accepts the current terms and acknowledges the privacy notice before using league tools, and again when they change.' }],
      },
    ],
    actions: [
      { href: '/manage/consent', label: 'Go to Player consent' },
      { href: '/privacy', label: 'My privacy requests' },
    ],
  },
  {
    slug: 'game-day',
    title: 'Game-day checklist and troubleshooting',
    summary: 'Prepare devices and connections, and know what to do when something goes wrong during a game.',
    category: 'gameday',
    audience: ['organizer', 'scorekeeper', 'timekeeper'],
    keywords: ['checklist', 'troubleshooting', 'offline', 'internet', 'wifi', 'hotspot', 'connection', 'battery', 'tablet', 'problem', 'not working', 'sync', 'backup', 'sound'],
    sections: [
      {
        id: 'before',
        title: 'The day before',
        blocks: [
          {
            type: 'list',
            items: [
              'Confirm each official has signed in at least once and can see the game in **Scorekeeping**.',
              'Check rosters and jersey numbers.',
              'Charge tablets and phones, and pack chargers.',
              'Print a scoresheet for each game as a paper backup.',
            ],
          },
        ],
      },
      {
        id: 'venue',
        title: 'At the venue',
        blocks: [
          {
            type: 'list',
            items: [
              'Connect to the venue Wi-Fi or a mobile hotspot and open Shotclock 30 minutes before tipoff.',
              'Sign in on the device you’ll use for the whole game.',
              'Timekeeper: claim clock control and select **Enable sound**.',
              'Pair the venue display and check that the clocks move.',
              'Turn off auto-lock or set a long screen timeout.',
            ],
          },
        ],
      },
      {
        id: 'status',
        title: 'What the connection status means',
        blocks: [
          {
            type: 'list',
            items: [
              '**Server confirmed**: everything on this device has reached Shotclock.',
              '**Saving** followed by a number: those changes are on their way. Keep going.',
              '**Offline** followed by a number waiting: changes are kept on this device and sent when the connection returns.',
              '**Connection interrupted**: the device is online but can’t reach Shotclock. It keeps retrying.',
            ],
          },
        ],
      },
      {
        id: 'offline',
        title: 'If the connection drops',
        blocks: [
          {
            type: 'steps',
            items: [
              'Keep recording. Don’t close the browser, sign out or clear its data.',
              'Move closer to the router or switch to a mobile hotspot.',
              'Wait until the status shows **Server confirmed**.',
              'End the period or finish the game only after the changes have synced.',
            ],
          },
        ],
      },
      {
        id: 'device',
        title: 'If a device fails',
        blocks: [
          {
            type: 'steps',
            items: [
              'Open the same game on another device, signed in as an official for the league.',
              'Select **Take over scoring**, or **Take over clock** on the clock console.',
              'Record missed plays from the paper scoresheet, and correct them afterwards in **All plays** if needed.',
            ],
          },
          { type: 'tip', text: 'Changes waiting on the failed device are sent if it comes back online and takes over again.' },
        ],
      },
      {
        id: 'clock',
        title: 'If the clock or display misbehaves',
        blocks: [
          {
            type: 'list',
            items: [
              '**Clock offline** on the display: the timekeeper’s device lost its connection. Use the backup clock until it reconnects.',
              'No sound: select **Enable sound** on the clock device and check its volume.',
              'Wrong time: pause and choose **Adjust time**.',
            ],
          },
        ],
      },
      {
        id: 'help',
        title: 'When to contact support',
        blocks: [
          { type: 'p', text: 'If something stops a game, contact support straight away using the details in the Help Center. Note the time, the game and any error reference you see.' },
        ],
      },
    ],
    actions: [{ href: '/scorekeeping', label: 'Open Scorekeeping' }],
  },
  {
    slug: 'getting-help',
    title: 'Getting help and sending feedback',
    summary: 'Report a problem, suggest an improvement, ask a question and follow our replies.',
    category: 'support',
    audience: ['organizer', 'scorekeeper', 'timekeeper'],
    keywords: ['help', 'support', 'feedback', 'bug', 'problem', 'report', 'suggestion', 'idea', 'improvement', 'contact', 'error', 'reference', 'reply'],
    sections: [
      {
        id: 'feedback',
        title: 'Send feedback',
        blocks: [
          { type: 'p', text: 'On organizer pages, choose **Help**, then **Send feedback**. In a game console, open **Help** and select **Report a problem**. Choose whether it’s a problem, a suggestion or a question, then describe it.' },
          {
            type: 'list',
            items: [
              'Say what you were doing, what you expected and what happened instead.',
              'Shotclock adds the page, browser, screen size and connection status unless you turn that off.',
              'Leave out passwords and players’ personal details, such as birth dates.',
            ],
          },
        ],
      },
      {
        id: 'replies',
        title: 'Follow our replies',
        blocks: [
          { type: 'p', text: '**Your feedback** shows the status of everything you’ve sent and our replies. Add details to an open item with **Add details**. We also email you when we reply.' },
        ],
      },
      {
        id: 'urgent',
        title: 'Urgent game-day problems',
        blocks: [{ type: 'p', text: 'If something stops a game, also call or message support using the details in the Help Center, so we can help straight away.' }],
      },
      {
        id: 'errors',
        title: 'Error references',
        blocks: [{ type: 'p', text: 'When a page fails, Shotclock shows a reference such as ERR-1A2B3C4D. Mention it in your feedback so we can find the problem quickly.' }],
      },
    ],
    actions: [{ href: '/feedback', label: 'Your feedback' }],
  },
  {
    slug: 'faq',
    title: 'Frequently asked questions',
    summary: 'Answers to common questions about access, scoring and the public website.',
    category: 'support',
    audience: ['organizer', 'scorekeeper', 'timekeeper'],
    keywords: ['faq', 'question', 'invitation', 'password', 'sign in', 'login', 'suspended', 'phone', 'account', 'delete account'],
    sections: [
      {
        id: 'access',
        title: 'Accounts and access',
        blocks: [
          {
            type: 'faq',
            items: [
              ['I didn’t receive my invitation.', 'Check your spam folder. Invitation links expire after seven days. Ask the person who invited you to resend it, which replaces the old link.'],
              ['I can’t sign in.', 'Use **Forgot password** on the sign-in page, and sign in with the email address your invitation was sent to.'],
              ['It says my organization’s access is suspended.', 'The Shotclock operator has paused your organization. Published pages stay online. Contact support to restore access.'],
              ['How do I delete my account?', 'Open **Account settings** from the account menu. If you own an organization, contact support to transfer it first.'],
            ],
          },
        ],
      },
      {
        id: 'scoring',
        title: 'Scoring',
        blocks: [
          {
            type: 'faq',
            items: [
              ['Can I score on a phone?', 'Yes. A tablet shows both rosters at once, but phones work too.'],
              ['Two officials opened the same game. Who is scoring?', 'Only one device scores at a time. Others see the game until one of them selects **Take over scoring**.'],
              ['What happens if I close the tab during a game?', 'Plays recorded on the device stay on it. Reopen the same game on the same device and they’re sent once it’s online.'],
              ['Can I change a final score?', 'Yes. Owners and admins correct scores on the Games page. A live-scored game is reopened first.'],
            ],
          },
        ],
      },
      {
        id: 'website',
        title: 'Public website',
        blocks: [
          {
            type: 'faq',
            items: [
              ['Why don’t player names appear on the website?', 'Players stay hidden until their permission is recorded in **Player consent**. Team scores and standings still appear.'],
              ['Why can’t families find our league?', 'Only published leagues with an active or completed season appear. Check **Website settings** in the league’s actions.'],
            ],
          },
        ],
      },
    ],
  },
]
