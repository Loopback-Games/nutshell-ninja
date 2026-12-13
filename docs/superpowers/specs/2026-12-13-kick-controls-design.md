# Kick controls, slide damage and bomb selection

## Why

Playtest feedback: Y should simply kick (holding up to reach a kick felt wrong), a second kick
should chain from the first, the slide should hurt what it hits, and the D-pad "doesn't switch
weapons". The last one turned out to be bomb choice: bombs were picked by holding up or down while
pressing the bomb button, which nothing on screen explains.

## What the player gets

**Y (keyboard K), on the ground**

| Input    | Move                                                   |
| -------- | ------------------------------------------------------ |
| Y        | Front kick                                             |
| Y, Y     | Spinning roundhouse: hits on both sides                |
| Down + Y | Bash: today's heavy strike                             |
| Up + Y   | Launcher (user's choice)                               |
| X then Y | The punch string can end in a kick (X, X, Y and so on) |

**In the air:** Y kicks, Down + Y is the fast drop (slam). X still punches, and X, X chains a
second punch instead of a kick, since Y is now the air kick.

**Slide:** a low hit for 1 damage on anything it runs into, once per enemy per slide. It trips the
enemy (a short pop and hitstun) and goes under a beetle's shell, flipping the beetle.

**Bombs:** one bomb is selected at a time, shown in the HUD. D-pad down (keyboard E) cycles
chestnut → pinecone → puffball, and RT (keyboard I) throws the selected one. Holding up or down no
longer picks the bomb.

## Approaches

- **Kicks from Hazel's own clips (chosen).** She has two kick clips, `front_kick_01` and
  `front_kick_02`. The front kick uses the first. The roundhouse plays the second while the view
  turns her a full circle, so it reads as a spin. The launcher keeps `front_kick_02`, without the
  spin.
- A new roundhouse animation from Tripo or Mixamo would look better, but it needs the user to
  re-export the character. It can replace the code spin later without touching the sim.

## Calls I made

- D-pad down cycles bombs, D-pad up still swaps weapons, and D-pad left and right still move. Down
  for moves now comes from the stick only, as up already did.
- Keyboard E cycles bombs (Q, the key beside it, swaps weapons).
- The cycle action takes the next free input bit, so recorded replays keep their meaning.
- The tutorial bubble for Y reads "Press {k} to kick; hold down as you press it to bash", and the
  bomb bubble names both the cycle button and the throw button.
- Kick numbers: front kick 2 damage, 40 ticks. Roundhouse 4 damage, 56 ticks, hitting from 0.6 behind
  her to 1.2 in front.
