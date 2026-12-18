Sort the prospect's reply into one intent:
- yes: wants the fixes or more info
- question: asks something
- call: wants a call or meeting
- not_now: polite no, maybe later
- stop: asks not to be contacted, unsubscribe, angry
- ooo: automatic out-of-office or auto-reply
- other
Return JSON: {"intent": "...", "summary": "one sentence of what they said"}.
