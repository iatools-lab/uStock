import {createContext,useContext} from 'react';
export const AnalyticsApiContext=createContext('/api');
export const useAnalyticsExport=()=>useContext(AnalyticsApiContext)+'/sales-export';
