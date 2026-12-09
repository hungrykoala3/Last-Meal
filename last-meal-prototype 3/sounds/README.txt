Sound files for call.js. Any file left out uses the built-in sound.

message.mp3   The voice message every player hears when they pick up the call.
              .m4a or .wav also work, so a Voice Memos (.m4a) export can go in as is.
              Read the script in CFG.voiceLine at the top of sketch.js, word for word:
              the call's captions show that text. Without this file, the browser's
              robot voice reads CFG.callFallbackLine.

ringtone.mp3  Replaces the ring made in code (.m4a and .wav work too). Use only a sound
              you have the rights to, such as one you made or a CC0 file from
              freesound.org. Apple's iPhone ringtones are copyrighted.
