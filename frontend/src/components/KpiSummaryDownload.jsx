import {ExcelButton} from './ExcelTable.jsx';
export default function KpiSummaryDownload({label,value,headers=[],rows=[],metadata=[]}){
 return <ExcelButton iconOnly title={label} headers={headers.length?headers:['Indicateur','Valeur']} rows={headers.length?rows:[[label,value]]} metadata={[["Indicateur",label],["Valeur affichée",value],...metadata]}/>;
}
