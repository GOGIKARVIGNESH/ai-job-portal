"""Encode only the frozen synthetic evaluation corpus with the real pinned model."""
import json
import sys
import time

import numpy as np
from job_portal_worker.semantic import Encoder, MODEL, REVISION, normalize_sections


def main() -> None:
    corpus = json.load(sys.stdin)
    started = time.perf_counter()
    encoder = Encoder()
    skills = {s['id']: s['canonicalName'] for s in corpus['skills']}
    candidates = [encoder.encode(normalize_sections([c['role'], c['text'], ', '.join(skills[s] for s in sorted(c['skillIds']))])) for c in corpus['candidates']]
    jobs = [encoder.encode(normalize_sections([j['title'], j['role'], j['text'], ', '.join(skills[s] for s in sorted(j['requiredSkillIds'])), ', '.join(skills[s] for s in sorted(j['preferredSkillIds']))])) for j in corpus['jobs']]
    scores = np.matmul(candidates, np.transpose(jobs)).clip(0, 1).tolist()
    cases = [
        ('paraphrase', 'Built REST services using Node.js and Express.', 'Backend JavaScript API development.'),
        ('unrelated', 'Built REST services using Node.js and Express.', 'Prepare meals and manage a restaurant kitchen.'),
        ('exact', 'React frontend development', 'React frontend development'),
        ('alias', 'Postgres relational database querying', 'PostgreSQL SQL database development'),
        ('sparse', 'Developer', 'Software developer'),
    ]
    observations = {name: float(np.dot(encoder.encode([a]), encoder.encode([b]))) for name, a, b in cases}
    assert observations['paraphrase'] > observations['unrelated']
    assert observations['exact'] > .999
    print(json.dumps({'model': MODEL, 'revision': REVISION, 'scores': scores, 'scenarios': observations, 'inferenceSeconds': time.perf_counter() - started}))


if __name__ == '__main__':
    main()
