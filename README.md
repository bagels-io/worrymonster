# Worry Monster

**A soft, sleepy monster who eats your worries.** Wake him, tell him what's bothering you, and feed him the note.

### [Meet him at worrymonster.bagels.io](https://worrymonster.bagels.io)

![Worry Monster awake in his bedroom, with a paper note ready for a worry](docs/images/note.jpg)

> Made during the **AIcoders hackathon event in Tokyo**, in December 2026.

## What happens

1. He's asleep in his bedroom. Tap to wake him.
2. Type a worry, or say it out loud.
3. Feed him the note. He crumples it, chews it, gulps it down, and now and then burps.
4. He writes you a kind reply and reads it to you. What's left of the worry goes in the jar.

|                   Asleep                    |                  After the word "dragon"                  |                   His reply                    |
| :-----------------------------------------: | :-------------------------------------------------------: | :--------------------------------------------: |
| ![Asleep on his rug](docs/images/sleep.jpg) | ![Breathing a heart made of fire](docs/images/dragon.jpg) | ![His note back to you](docs/images/reply.jpg) |

There are secrets too. Try feeding him the word "dragon", tapping his tummy, or visiting in December.

## Your worries stay with you

- What you type or say **never leaves your browser**. It isn't sent, logged or saved.
- Speech is turned into words on your own device, not by an online service.
- The only thing the server keeps is how many worries everyone has fed him in total.
- There are no accounts.
- If a worry sounds serious, he doesn't eat it. He asks you to talk to a real person and links to a helpline. This check is a simple list of phrases, so it can miss things. He's a toy, not a substitute for help.

He can be installed as an app, and works with no internet.

## What it cost

**About $3 in real money.** Claude ran on an existing subscription, so it added nothing to the bill. At pay-as-you-go prices it would have cost about $150.

| What                                                       |         Paid | Pay-as-you-go price |
| ---------------------------------------------------------- | -----------: | ------------------: |
| Claude Opus 5.6, which wrote the code (via Claude Code)    |           $0 |          about $150 |
| Nano Banana, for the pictures                              |     about $2 |            about $2 |
| ElevenLabs, for his voice, the sound effects and the music |     about $1 |            about $1 |
| **Total**                                                  | **about $3** |      **about $153** |

Claude used about **148 million tokens**:

| Tokens                                           |          How many | Pay-as-you-go price |
| ------------------------------------------------ | ----------------: | ------------------: |
| Read again from memory (cache reads)             |     135.5 million |                 $27 |
| Read for the first time (input and cache writes) |      11.0 million |                 $88 |
| Written by Claude (output)                       |       1.7 million |                 $35 |
| **Total**                                        | **148.3 million** |            **$150** |

These are estimates, worked out on 24 December 2026 from Claude Code's own records and Anthropic's API prices. They leave out the first prototype, which was made on another computer. The server is shared with other sites, and people's time isn't counted.

## How it's made

- **The scene** is drawn live with [Three.js](https://threejs.org): about 15,000 strands of fur, a note that bends and crumples like paper, and light taken from the painted room.
- **The page** is [Next.js](https://nextjs.org), React and TypeScript, with a small SQLite database for the total.
- **The pictures** started as Nano Banana drawings, cut into layers so that each part of him can move.
- **His voice, the sounds and the music** were made with ElevenLabs and recorded ahead of time, so nothing you write is ever sent there.
- **Listening** uses [Vosk](https://alphacephei.com/vosk/) in the browser.

[How it works, in detail](docs/DEVELOPMENT.md)

## Run it yourself

You need Node.js 24 or newer. There are no keys to set up.

```sh
npm ci
npm run dev -- -p 3301
```

Then open http://localhost:3301.

## Licence

[MIT](LICENSE): the code, pictures, voice, sounds and music are all free to use, change and share, as long as you keep the licence notice. The things listed below have their own licences.

## Credits

- Speech recognition: [vosk-browser](https://github.com/ccoreilly/vosk-browser) and the Vosk small English US model (Apache 2.0)
- Textures in the film mockup in `art/unreal/`: [Poly Haven](https://polyhaven.com) (CC0)
