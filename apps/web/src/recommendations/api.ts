import type {RecommendationPage} from '@job-portal/contracts';
import {readData} from '../auth-api';
export async function recommendations(query:URLSearchParams):Promise<RecommendationPage>{
 const response=await fetch('/api/v1/recommendations/me?'+query,{credentials:'same-origin',cache:'no-store'});
 if(!response.ok)await readData(response);
 return response.json();
}
