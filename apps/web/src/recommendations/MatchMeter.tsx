import type {MatchExplanation} from '@job-portal/contracts';
export function MatchMeter({match}:{match:MatchExplanation}){
 const score=match.hybridScore??match.baselineScore;
 return <div className="match-summary"><div><span className="eyebrow">{match.mode==='hybrid'?'Hybrid alignment':'Structured alignment'}</span><p><strong className="match-value">{score===null?'—':score.toFixed(1)}</strong><span className="muted"> / 100</span></p></div><div className="match-context"><p>An alignment heuristic, not a qualification or hiring prediction.</p>{score!==null&&<meter min={0} max={100} value={score} aria-label="Alignment heuristic"/>}{match.semantic&&<small>{match.semantic.applied?`Semantic relevance ${(match.semantic.score!*100).toFixed(1)} / 100 · 25% contribution`:`Semantic evidence: ${match.semantic.status}. Using structured ranking.`}</small>}</div></div>;
}
