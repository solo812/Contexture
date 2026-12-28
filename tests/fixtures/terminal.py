# Runs a command in a terminal of its own and answers its questions in order.
# Arguments: a JSON list of [text to wait for, answer], then the command.
import json, os, pty, select, sys, time

answers = json.loads(sys.argv[1])
pid, fd = pty.fork()
if pid == 0:
    os.execvp(sys.argv[2], sys.argv[2:])
seen, at, began = b'', 0, time.time()
while time.time() - began < 60:
    if select.select([fd], [], [], 0.1)[0]:
        try:
            data = os.read(fd, 65536)
        except OSError:
            data = b''
        if not data:
            break
        seen += data
    if answers and answers[0][0].encode() in seen[at:]:
        at = seen.index(answers[0][0].encode(), at) + len(answers[0][0].encode())
        os.write(fd, answers.pop(0)[1].encode() + b'\n')
else:
    os.kill(pid, 9)
_, status = os.waitpid(pid, 0)
print(json.dumps({'status': os.waitstatus_to_exitcode(status) if hasattr(os, 'waitstatus_to_exitcode') else status >> 8,
                  'text': seen.decode(errors='replace').replace('\r\n', '\n'), 'unasked': answers}))
