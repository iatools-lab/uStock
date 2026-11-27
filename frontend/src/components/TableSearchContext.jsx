import {createContext,useContext} from 'react';
export const TableSearchContext=createContext('');
export const useTableSearch=()=>useContext(TableSearchContext);
