// Synthetic June 2026 market. Dates are frozen to make age and tour boundaries reproducible.
export const today = '2026-06-12';
const districts = ['Park Hill', 'South Pier', 'Juniper', 'Lakeview', 'North End'];
const streets = ['Woodland Way', 'Lowell Place', 'Bay Street', 'Fairmont Avenue', 'Lark Road',
  'Oakwood Lane', 'Lexington Street', 'Bridge Avenue', 'Clark Drive', 'Belmont Court',
  'Glenwood Road', 'Walnut Street', 'Willow Lane', 'Cove Way', 'Vista Drive', 'Lincoln Terrace'];
const styles = ['Modern farmhouse', 'Craftsman', 'Contemporary', 'Colonial', 'Bungalow', 'Gable',
  'Traditional', 'Ranch', 'Craftsman', 'Cottage', 'Townhouse', 'Contemporary'];
const extras = ['a garden terrace', 'an airy reading nook', 'a detached studio', 'an open dining room',
  'a roomy walk-in pantry', 'a shaded courtyard', 'a private balcony', 'a bright breakfast room'];
const photo = n => '/photos/' + String(n).padStart(2,'0') + '.jpg';
const date = offset => new Date(Date.parse(today) + offset*86400000).toISOString().slice(0,10);
export function catalog(){
  return Array.from({length:100},(_,i)=>{
    const beds = 2 + ((i*7+1)%5);
    const area = beds * 448 + (i*173+469)%750;
    const district = districts[(Math.floor(i/5)+i)%5];
    const price = Math.round((area*(230+(i*23+83)%111))/1000)*1000;
    const exterior = i%12+1;
    return {
      id:'H'+String(i+1).padStart(3,'0'), district,
      address:(124+i*13)+' '+streets[i%streets.length], beds, baths:1.5+(i*3+2)%5/2, area, price,
      year:1948+(i*17+68)%78, parking:1+(i%3), type:styles[(exterior-1)%styles.length],
      description:'Come home to '+district+'. This '+beds+'-bedroom home pairs '+extras[i%8]+
        ' with '+extras[(i+3+Math.floor(i/8)%4)%8]+'. Enjoy '+['the lakeside trail','local cafés','the Saturday market','the community garden','the river walk'][districts.indexOf(district)]+' nearby.',
      listed:date(-((i*23+2)%91)), photos:[photo(exterior),photo(13+i%2),photo(15+Math.floor(i/2)%2)],
      openHouse:i%3===0?{date:date(1+i%2),start:i%2?'10:00':'13:00',end:i%2?'12:00':'15:00'}:null
    };
  });
}
