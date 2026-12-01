import importlib.util
import io
import json
import subprocess
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / 'relink-relay/pool/aie_shanghai_2026/role_codes.py'
spec = importlib.util.spec_from_file_location('role_codes', SCRIPT)
roles = importlib.util.module_from_spec(spec)
spec.loader.exec_module(roles)

NODE = '/admin/node/demo'
PREP = '/admin/prep/amy'
COPY = PREP + '/from-bot?node=demo'
REMOVE = NODE + '/members'
DELETE = '/admin/agent/amy'
CODE = '/admin/code/S1111111'
MISSING = {'error': 'not_found'}
BACKUP = {'name': 'Amy', 'from_bot': True}
ACKS = [(('POST', COPY), {'ok': True, 'key': 'amy', 'prep': BACKUP}),
        (('POST', REMOVE), {'node': 'demo', 'members': 0}),
        (('DELETE', DELETE), {'ok': True, 'removed': 'amy'})]


class RetirementTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=ROOT)
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name)
        self.codes = self.directory / 'role_codes.json'
        (self.directory / 'official.json').write_text(json.dumps({
            'speakers': [{'handle': 'amy', 'name': {'en': 'Amy'}}], 'sessions': [],
        }))
        self.pending = []
        self.calls = []
        for mock in (patch.object(roles, 'HERE', temp.name), patch.object(roles, 'POOL', temp.name),
                     patch.object(roles, 'key', return_value='fake'),
                     patch.object(roles, 'code', return_value='S1111111'),
                     patch.object(subprocess, 'run', side_effect=self.transport),
                     patch('builtins.input', return_value='yes')):
            mock.start()
            self.addCleanup(mock.stop)
        output = redirect_stdout(io.StringIO())
        output.__enter__()
        self.addCleanup(output.__exit__, None, None, None)

    def transport(self, args, *, input, **kwargs):
        method = args[args.index('-X') + 1]
        path = next(arg[len(roles.B):] for arg in args if arg.startswith(roles.B + '/'))
        self.assertEqual(args[args.index('-w') + 1], '\n%{http_code}')
        # the key comes from a file (-H @file), never on the command line (main, 11-23)
        self.assertFalse(any('fake' in arg or 'x-relay-key' in arg for arg in args))
        self.assertIn('x-relay-key: fake', Path(args[args.index('-H') + 1][1:]).read_text())
        self.calls.append((method, path, json.loads(input) if input else None))
        expected, reply = self.pending.pop(0)
        self.assertEqual((method, path), expected)
        if isinstance(reply, Exception):
            raise reply
        if isinstance(reply, subprocess.CompletedProcess):
            return reply
        return subprocess.CompletedProcess([], 0, stdout=json.dumps(reply).encode() + b'\n200')

    def test_retire_then_generate_and_rerun(self):
        self.pending = ACKS + [(('GET', NODE), {'members': [{'handle': 'amy'}]}),
                               (('PUT', CODE), {})]
        roles.main('demo', 0, False, retiring=['amy', 'amy'])
        self.assertEqual(self.calls[1][2], {'add': [], 'remove': ['amy']})
        self.assertEqual(self.calls[-1][2], {'role': 'speaker', 'node': 'demo', 'prep': 'amy'})
        self.assertEqual(json.loads(self.codes.read_text())['speakers']['amy'], CODE.split('/')[-1])
        self.assertFalse(self.pending)

        # A later ordinary run also preserves the copy. The code is reused.
        self.pending = [(('GET', NODE), {'members': []}), (('GET', PREP), BACKUP), (('PUT', CODE), {})]
        with patch.object(roles, 'code', side_effect=AssertionError('regenerated')):
            roles.main('demo', 0, False)
        self.assertFalse(self.pending)

    def test_ambiguous_steps_stop_before_next_handle_or_generation(self):
        for step, replies in enumerate([
            [{'error': 'no_bot'}, {}, {'ok': True, 'key': 'bob', 'prep': BACKUP},
             {'ok': 1, 'key': 'amy', 'prep': BACKUP}, {'ok': True, 'key': 'amy', 'prep': {}}],
            [{}, {'node': 'demo'}, {'node': 'elsewhere', 'members': 0},
             {'node': 'demo', 'members': False}, {'node': 'demo', 'members': -1}],
            [{'ok': True}, {'ok': True, 'removed': 'bob'}, {'ok': False, 'removed': 'amy'}],
        ]):
            valid_body = json.dumps(ACKS[step][1]).encode()
            failures = [
                subprocess.CompletedProcess([], 0, stdout=valid_body + b'\n503'),
                subprocess.CompletedProcess([], 28, stdout=valid_body + b'\n200'),
                subprocess.CompletedProcess([], 0, stdout=b'<html>\n200'),
                subprocess.TimeoutExpired('curl', 90),
            ]
            for reply in replies + failures:
                with self.subTest(step=step, reply=reply):
                    self.pending = ACKS[:step] + [(ACKS[step][0], reply)]
                    with self.assertRaisesRegex(SystemExit, 'amy: .*before retrying'):
                        roles.main('demo', 0, False, retiring=['amy', 'bob'])
                    self.assertFalse(self.pending)
                    self.assertFalse(self.codes.exists())

    def test_retry_after_failed_membership_removal_refreshes_copy(self):
        self.pending = [ACKS[0], (('POST', REMOVE), {'error': 'unavailable'})]
        with self.assertRaisesRegex(SystemExit, 'amy:'):
            roles.main('demo', 0, False, retiring=['amy'])
        self.assertFalse(self.pending)

        fresh = {'ok': True, 'key': 'amy', 'prep': {**BACKUP, 'name': 'Updated Amy'}}
        self.pending = [(('POST', COPY), fresh), *ACKS[1:],
                        (('GET', NODE), {'members': []}), (('PUT', CODE), {})]
        roles.main('demo', 0, False, retiring=['amy'])
        self.assertFalse(self.pending)
        self.assertEqual(self.calls[-1][2]['prep'], 'amy')
        self.assertTrue(self.codes.exists())

    def test_retry_after_lost_delete_reply_requires_live_copy(self):
        self.pending = [*ACKS[:2], (('DELETE', DELETE), subprocess.TimeoutExpired('curl', 90))]
        with self.assertRaisesRegex(SystemExit, 'amy:'):
            roles.main('demo', 0, False, retiring=['amy'])
        self.assertFalse(self.pending)
        self.pending = [(('POST', COPY), subprocess.CompletedProcess([], 0, stdout=b'{"error":"no_bot"}\n404'))]
        with self.assertRaisesRegex(SystemExit, 'HTTP 404'):
            roles.main('demo', 0, False, retiring=['amy'])
        self.assertFalse(self.pending)
        self.assertFalse(self.codes.exists())

    def test_ordinary_programme_and_member_codes(self):
        for current in [MISSING, {'name': 'Old programme'}]:
            self.pending = [(('GET', NODE), {'members': []}), (('GET', PREP), current),
                            (('PUT', PREP), {}), (('PUT', CODE), {})]
            roles.main('demo', 0, False)
            self.assertEqual(self.calls[-2][2]['name'], 'Amy')
            self.assertFalse(self.pending)
        self.pending = [(('GET', NODE), {'members': [{'handle': 'amy'}]}), (('PUT', CODE), {})]
        roles.main('demo', 0, False)
        self.assertEqual(self.calls[-1][2]['handle'], 'amy')
        self.assertFalse(self.pending)

    def test_partial_batch_stops_and_preserves_existing_codes(self):
        original = '{"speakers":{"amy":"SEXIST01"},"organizers":[]}'
        self.codes.write_text(original)
        self.pending = ACKS + [(('POST', '/admin/prep/bob/from-bot?node=demo'), {'error': 'no_bot'})]
        with self.assertRaisesRegex(SystemExit, 'bob:'):
            roles.main('demo', 0, False, retiring=['amy', 'bob', 'eve'])
        self.assertFalse(self.pending)
        self.assertEqual(self.codes.read_text(), original)

    def test_unreadable_backup_stops_ordinary_retry(self):
        self.pending = [(('GET', NODE), {'members': []}), (('GET', PREP), {})]
        with self.assertRaisesRegex(SystemExit, 'unrecognized standby record'):
            roles.main('demo', 0, False)
        self.assertFalse(self.pending)
        self.assertFalse(self.codes.exists())

    def test_dry_run_and_declined_confirmation(self):
        roles.main('demo', 0, True, retiring=['amy'])
        with patch('builtins.input', return_value='no'), self.assertRaises(SystemExit):
            roles.main('demo', 0, False, retiring=['amy'])
        self.assertFalse(self.calls)
        self.assertFalse(self.codes.exists())


if __name__ == '__main__':
    unittest.main()
