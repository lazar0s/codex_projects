import { db } from './database';
import {
  DEFAULT_SETTINGS,
  type Band,
  type Setlist,
  type Song,
} from '../types/models';

const BAND_ID = 'band-midnight-acoustic';

function nowIso(offsetMinutes = 0): string {
  return new Date(Date.now() + offsetMinutes * 60_000).toISOString();
}

export function createSeedData(): {
  band: Band;
  songs: Song[];
  setlists: Setlist[];
} {
  const ts = nowIso(-60);

  const band: Band = {
    id: BAND_ID,
    bandId: BAND_ID,
    name: 'The Midnight Acoustic',
    description: 'Acoustic folk & roots trio for Friday pub sessions and Sunday recitals.',
    inviteCode: 'MIDNIGHT-42A',
    members: [
      {
        id: 'mem-1',
        name: 'Alex Morgan',
        email: 'alex@example.com',
        role: 'leader',
        instrument: 'Vocals / Acoustic Guitar',
      },
      {
        id: 'mem-2',
        name: 'Samira Chen',
        email: 'samira@example.com',
        role: 'member',
        instrument: 'Fiddle / Harmony Vocals',
      },
      {
        id: 'mem-3',
        name: 'Jordan Brooks',
        email: 'jordan@example.com',
        role: 'member',
        instrument: 'Upright Bass',
      },
    ],
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
    version: 1,
    syncStatus: 'local',
  };

  const songs: Song[] = [
    {
      id: 'song-amazing-grace',
      bandId: BAND_ID,
      title: 'Amazing Grace',
      artist: 'John Newton (Traditional)',
      key: 'G',
      capo: 0,
      tempo: 78,
      timeSignature: '3/4',
      durationSec: 215,
      tags: ['folk', 'ballad', 'opener', 'acoustic'],
      notes: 'Start a cappella on first two words, acoustic swells in on verse 2.',
      defaultScrollSpeed: 0.9,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: 'local',
      content: `{title: Amazing Grace}
{artist: John Newton (Traditional)}
{key: G}
{tempo: 78}
{time: 3/4}
{duration: 3:35}

{comment: Gentle 3/4 waltz feel — acoustic guitar rings out on beat 1}

{start_of_verse: Verse 1}
A[G]mazing grace, how [C]sweet the [G]sound
That saved a wretch like [D]me
I [G]once was lost, but [C]now am [G]found
Was blind, but [D]now I [G]see
{end_of_verse}

{start_of_verse: Verse 2}
'Twas [G]grace that taught my [C]heart to [G]fear
And grace my fears re[D]lieved
How [G]precious did that [C]grace ap[G]pear
The hour I [D]first be[G]lieved
{end_of_verse}

{start_of_chorus: Verse 3 (Harmony)}
Through [G]many dangers, [C]toils and [G]snares
I have already [D]come
'Tis [G]grace hath brought me [C]safe thus [G]far
And grace will [D]lead me [G]home
{end_of_chorus}

{start_of_verse: Verse 4}
When [G]we've been there ten [C]thousand [G]years
Bright shining as the [D]sun
We've [G]no less days to [C]sing God's [G]praise
Than when we [D]first be[G]gun
{end_of_verse}`,
    },
    {
      id: 'song-rising-sun',
      bandId: BAND_ID,
      title: 'House of the Rising Sun',
      artist: 'Traditional',
      key: 'Am',
      capo: 2,
      tempo: 112,
      timeSignature: '6/8',
      durationSec: 268,
      tags: ['classic', 'folk-rock', 'minor'],
      notes: 'Arpeggiated 6/8 picking pattern. Watch the E7 turnaround.',
      defaultScrollSpeed: 1.0,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: 'local',
      content: `{title: House of the Rising Sun}
{artist: Traditional}
{key: Am}
{capo: 2}
{tempo: 112}
{time: 6/8}
{duration: 4:28}

{comment: Intro arpeggio x2: [Am] [C] [D] [F] [Am] [E7] [Am] [E7]}

{start_of_verse: Verse 1}
There [Am]is a [C]house in [D]New Or[F]leans
They [Am]call the [C]Rising [E7]Sun
And it's [Am]been the [C]ruin of [D]many a poor [F]boy
And [Am]Lord, I [E7]know I'm [Am]one
{end_of_verse}

{start_of_verse: Verse 2}
My [Am]mother [C]was a [D]tailor [F]
She [Am]sewed my [C]new blue [E7]jeans
My [Am]father [C]was a [D]gamblin' [F]man
[Am]Down in [E7]New Or[Am]leans
{end_of_verse}

{start_of_bridge: Organ / Fiddle Solo}
[Am]  [C]  [D]  [F]
[Am]  [C]  [E7]  [E7]
[Am]  [C]  [D]  [F]
[Am]  [E7]  [Am]  [E7]
{end_of_bridge}

{start_of_verse: Verse 3}
Now the [Am]only [C]thing a [D]gambler [F]needs
Is a [Am]suitcase [C]and a [E7]trunk
And the [Am]only [C]time that [D]he'll be satis[F]fied
Is [Am]when he's [E7]on a [Am]drunk
{end_of_verse}

{start_of_verse: Outro}
Oh [Am]mother [C]tell your [D]children [F]
Not to [Am]do what [C]I have [E7]done
Spend your [Am]lives in [C]sin and [D]misery
In the [Am]House of the [E7]Rising [Am]Sun
{end_of_verse}`,
    },
    {
      id: 'song-scarborough-fair',
      bandId: BAND_ID,
      title: 'Scarborough Fair',
      artist: 'Traditional English Ballad',
      key: 'Dm',
      capo: 0,
      tempo: 88,
      timeSignature: '3/4',
      durationSec: 196,
      tags: ['folk', 'ballad', 'harmony', 'minor'],
      notes: 'Keep vocals soft and airy. Upright bass bows long roots on verse 2.',
      defaultScrollSpeed: 0.95,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: 'local',
      content: `{title: Scarborough Fair}
{artist: Traditional English Ballad}
{key: Dm}
{tempo: 88}
{time: 3/4}
{duration: 3:16}

{comment: Dorian mode feel — let bass notes sustain}

{start_of_verse: Verse 1}
Are you [Dm]going to [C]Scarborough [Dm]Fair
[F]Parsley, [Dm]sage, rose[G]mary and [Dm]thyme
Re[F]member [C]me to one who [Dm]lives there
[Dm]He once [C]was a true [Dm]love of mine
{end_of_verse}

{start_of_verse: Verse 2}
Tell him to [Dm]make me a [C]cambric [Dm]shirt
[F]Parsley, [Dm]sage, rose[G]mary and [Dm]thyme
With[F]out no [C]seams nor [Dm]needlework
Then [Dm]he'll be a [C]true love of [Dm]mine
{end_of_verse}

{start_of_verse: Verse 3}
Tell him to [Dm]find me an [C]acre of [Dm]land
[F]Parsley, [Dm]sage, rose[G]mary and [Dm]thyme
Be[F]tween the [C]salt water [Dm]and the sea strand
Then [Dm]he'll be a [C]true love of [Dm]mine
{end_of_verse}

{start_of_chorus: Instrumental Tag}
{start_of_tab}
e|-----1---0-------|-----1---3---1---|
B|---3---3---3-----|---3---3---3-----|
G|-2-----------2---|-2---------------|
D|-0---------------|-----------------|
{end_of_tab}
{end_of_chorus}`,
    },
    {
      id: 'song-whiskey-in-the-jar',
      bandId: BAND_ID,
      title: 'Whiskey in the Jar',
      artist: 'Traditional Irish',
      key: 'G',
      capo: 0,
      tempo: 132,
      timeSignature: '4/4',
      durationSec: 230,
      tags: ['upbeat', 'irish', 'crowd-favorite', 'encore'],
      notes: 'Clap-along on final chorus! Double time outro riff.',
      defaultScrollSpeed: 1.15,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: 'local',
      content: `{title: Whiskey in the Jar}
{artist: Traditional Irish}
{key: G}
{tempo: 132}
{time: 4/4}
{duration: 3:50}

{comment: Count in 1-2-3-4! Big acoustic strum on the chorus}

{start_of_verse: Verse 1}
As [G]I was going over the [Em]far famed Kerry mountains
I [C]met with Captain Farrell and his [G]money he was [D]counting
I [G]first produced my pistol and I [Em]then produced my rapier
Saying [C]"Stand and deliver," for [G]he were a bold de[D]ceiver
{end_of_verse}

{start_of_chorus: Chorus}
Musha [D]ring dum a doo dum a da
[G]Whack for my daddy-o
[C]Whack for my daddy-o
There's [G]whiskey [D]in the [G]jar
{end_of_chorus}

{start_of_verse: Verse 2}
I [G]counted out his money and it [Em]made a pretty penny
I [C]put it in my pocket and I [G]took it home to [D]Jenny
She [G]sighed and she swore that she [Em]never would deceive me
But the [C]devil take the women for they [G]never can be [D]easy
{end_of_verse}

{start_of_chorus: Chorus}
Musha [D]ring dum a doo dum a da
[G]Whack for my daddy-o
[C]Whack for my daddy-o
There's [G]whiskey [D]in the [G]jar
{end_of_chorus}

{start_of_verse: Verse 3}
I [G]went into my chamber all [Em]for to take a slumber
I [C]dreamt of gold and jewels and for [G]sure it was no [D]wonder
But [G]Jenny drew my charges and she [Em]filled them up with water
Then [C]sent for Captain Farrell to be [G]ready for the [D]slaughter
{end_of_verse}

{start_of_chorus: Chorus (Big Finish)}
Musha [D]ring dum a doo dum a da
[G]Whack for my daddy-o
[C]Whack for my daddy-o
There's [G]whiskey [D]in the [G]jar
{end_of_chorus}`,
    },
    {
      id: 'song-wayfaring-stranger',
      bandId: BAND_ID,
      title: 'Wayfaring Stranger',
      artist: 'Traditional American',
      key: 'Em',
      capo: 3,
      tempo: 82,
      timeSignature: '4/4',
      durationSec: 245,
      tags: ['folk', 'roots', 'minor', 'ballad'],
      notes: 'Moody bass drone underneath the first verse.',
      defaultScrollSpeed: 0.95,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: 'local',
      content: `{title: Wayfaring Stranger}
{artist: Traditional American}
{key: Em}
{capo: 3}
{tempo: 82}
{time: 4/4}
{duration: 4:05}

{comment: Sparse picking — let the bass line breathe}

{start_of_verse: Verse 1}
I am a [Em]poor wayfaring stranger
A-traveling [Am]through this world of [Em]woe
And there's no sickness, toil, nor danger
In that bright [Am]land to which I [Em]go
{end_of_verse}

{start_of_chorus: Chorus}
I'm going [C]there to see my [G]father
I'm going [C]there no more to [B7]roam
I'm only [Em]going over Jordan
I'm only [Am]going [B7]over [Em]home
{end_of_chorus}

{start_of_verse: Verse 2}
I know dark [Em]clouds will gather 'round me
I know my [Am]way is rough and [Em]steep
Yet beauteous fields lie just before me
Where God's re[Am]deemed their vigils [Em]keep
{end_of_verse}

{start_of_chorus: Chorus}
I'm going [C]there to see my [G]mother
She said she'd [C]meet me when I [B7]come
I'm only [Em]going over Jordan
I'm only [Am]going [B7]over [Em]home
{end_of_chorus}`,
    },
    {
      id: 'song-danny-boy',
      bandId: BAND_ID,
      title: 'Danny Boy',
      artist: 'Frederic Weatherly / Londonderry Air',
      key: 'F',
      capo: 0,
      tempo: 68,
      timeSignature: '4/4',
      durationSec: 255,
      tags: ['irish', 'ballad', 'closer'],
      notes: 'Watch the ritardando on the final two lines.',
      defaultScrollSpeed: 0.85,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: 'local',
      content: `{title: Danny Boy}
{artist: Frederic Weatherly / Londonderry Air}
{key: F}
{tempo: 68}
{time: 4/4}
{duration: 4:15}

{comment: Rubato feel — follow vocal phrasing}

{start_of_verse: Verse 1}
Oh Danny [F]boy, the pipes, the [F7]pipes are [Bb]calling
From glen to [F]glen, and down the [Dm]mountain [C7]side
The summer's [F]gone, and all the [F7]roses [Bb]falling
It's you, it's [F]you must [C7]go and I must [F]bide
{end_of_verse}

{start_of_chorus: Chorus}
But come ye [F]back when [Bb]summer's in the [F]meadow
Or when the [Dm]valley's [Bb]hushed and white with [C7]snow
It's I'll be [F]here in [Bb]sunshine or in [F]shadow
Oh Danny [Dm]boy, oh Danny [Gm7]boy, I [C7]love you [F]so
{end_of_chorus}

{start_of_verse: Verse 2}
But when ye [F]come, and all the [F7]flowers are [Bb]dying
If I am [F]dead, as dead I [Dm]well may [C7]be
You'll come and [F]find the place where [F7]I am [Bb]lying
And kneel and [F]say an [C7]Ave there for [F]me
{end_of_verse}

{start_of_chorus: Final Refrain (Slow)}
And I shall [F]hear, though [Bb]soft you tread a[F]bove me
And all my [Dm]grave will [Bb]warmer, sweeter [C7]be
For you will [F]bend and [Bb]tell me that you [F]love me
And I shall [Dm]sleep in peace un[Gm7]til you [C7]come to [F]me
{end_of_chorus}`,
    },
  ];

  const today = new Date();
  const friday = new Date(today);
  friday.setDate(today.getDate() + ((5 - today.getDay() + 7) % 7 || 7));
  const sunday = new Date(today);
  sunday.setDate(today.getDate() + ((7 - today.getDay()) % 7 || 7));

  const setlists: Setlist[] = [
    {
      id: 'setlist-friday-showcase',
      bandId: BAND_ID,
      name: 'Friday Acoustic Showcase',
      venue: 'The Copper Lantern Lounge',
      gigDate: friday.toISOString().slice(0, 10),
      notes: 'Doors at 7:30 PM. Two vocal mics + DI for acoustic & upright bass. Keep break tight (~10 min).',
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: 'local',
      items: [
        { id: 'item-s1', type: 'section', label: 'Set 1 — Intimate Roots' },
        {
          id: 'item-1',
          type: 'song',
          songId: 'song-amazing-grace',
          stageNote: 'Open a cappella for 2 words, then G chord swell.',
        },
        {
          id: 'item-2',
          type: 'song',
          songId: 'song-scarborough-fair',
          transposeOverride: 2,
          stageNote: 'Raised +2 to Em for Samira harmony lead.',
        },
        {
          id: 'item-3',
          type: 'song',
          songId: 'song-wayfaring-stranger',
          capoOverride: 2,
          stageNote: 'Check tuning before count-in.',
        },
        { id: 'item-br', type: 'section', label: 'Intermission', durationSec: 600 },
        { id: 'item-s2', type: 'section', label: 'Set 2 — Crowd Favorites' },
        {
          id: 'item-4',
          type: 'song',
          songId: 'song-rising-sun',
          stageNote: 'Extend fiddle solo if crowd is singing along.',
        },
        {
          id: 'item-5',
          type: 'song',
          songId: 'song-whiskey-in-the-jar',
          stageNote: 'Get audience clapping on bridge!',
        },
        { id: 'item-enc', type: 'section', label: 'Encore' },
        {
          id: 'item-6',
          type: 'song',
          songId: 'song-danny-boy',
          stageNote: 'Slow rubato ending — let final F chord ring.',
        },
      ],
    },
    {
      id: 'setlist-sunday-rehearsal',
      bandId: BAND_ID,
      name: 'Sunday Rehearsal',
      venue: 'Garage Studio B',
      gigDate: sunday.toISOString().slice(0, 10),
      notes: 'Focus on vocal harmony entries and tempo consistency.',
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: 'local',
      items: [
        { id: 'item-r-sec', type: 'section', label: 'Harmony Warmup' },
        { id: 'item-r1', type: 'song', songId: 'song-scarborough-fair' },
        { id: 'item-r2', type: 'song', songId: 'song-danny-boy' },
        { id: 'item-r-sec2', type: 'section', label: 'Arrangement Tightening' },
        { id: 'item-r3', type: 'song', songId: 'song-whiskey-in-the-jar' },
        { id: 'item-r4', type: 'song', songId: 'song-rising-sun' },
      ],
    },
  ];

  return { band, songs, setlists };
}

let seedPromise: Promise<void> | null = null;

export async function seedDatabaseIfEmpty(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    const existingSettings = await db.settings.get('singleton');
    if (!existingSettings) {
      await db.settings.put(DEFAULT_SETTINGS);
    }

    const songCount = await db.songs.count();
    const setlistCount = await db.setlists.count();
    const bandCount = await db.bands.count();

    if (songCount === 0 && setlistCount === 0 && bandCount === 0) {
      const { band, songs, setlists } = createSeedData();
      await db.transaction('rw', [db.bands, db.songs, db.setlists], async () => {
        await db.bands.put(band);
        await db.songs.bulkPut(songs);
        await db.setlists.bulkPut(setlists);
      });
    }
  })();

  return seedPromise;
}
