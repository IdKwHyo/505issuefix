const { EventEmitter } = require("node:events");
const assert = require("node:assert/strict");
const { mock } = require("node:test");
const path = require("node:path");

const { Conversation, DefaultAudioInterface } = require(
    path.resolve(process.argv[2], "api/resources/conversationalAi/conversation"),
);

const timers = () => process.getActiveResourcesInfo().filter((n) => n === "Timeout").length;

async function probe(i) {
    const socket = Object.assign(new EventEmitter(), {
        readyState: 1,
        send() {},
        close() {
            throw Error("client close should not be necessary");
        },
    });
    const audio = new DefaultAudioInterface();
    const stop = mock.method(audio, "stop");
    const call = new Conversation({
        client: {},
        agentId: "agent_test",
        requiresAuth: false,
        audioInterface: audio,
        webSocketFactory: { create: () => socket },
    });

    const listener = mock.fn();
    call.on("session_ended", listener);
    const before = timers();
    const started = call.startSession();
    socket.emit("open");
    await started;
    const streaming = timers() - before;

    const code = i % 2 ? 1011 : 1000;
    socket.readyState = 3;
    socket.emit("close", code, Buffer.from("done"));

    const state = {
        code,
        ended: listener.mock.callCount(),
        reason: listener.mock.calls[0]?.arguments[3].reason,
        stops: stop.mock.callCount(),
        timersDuringCall: streaming,
        timersAfterEnd: timers() - before,
        inputStillAttached: Boolean(audio.inputCallback),
    };
    if (i < 2) console.log(JSON.stringify(state));
    assert.equal(state.ended, 1);
    assert.equal(state.reason, code === 1000 ? "agent" : "error");
    assert.equal(state.timersDuringCall, 2);
    if (process.argv[3] !== "baseline") {
        assert.equal(state.stops, 1);
        assert.equal(state.timersAfterEnd, 0);
        assert.equal(state.inputStillAttached, false);
    }
}

(async () => {
    const count = Number(process.argv[4]);
    for (let i = 0; i < count; i++) await probe(i);
    console.log(count + " sessions observed");
})();
