"use client";

interface AvatarSpec {
  src: string;
  bgClass: string;
}

const MALE_AVATARS: readonly AvatarSpec[] = [
  { src: "/avatars/avatar-male-1.svg", bgClass: "bg-[#ecfdf5]" },
  { src: "/avatars/avatar-male-2.svg", bgClass: "bg-[#fef3c7]" },
  { src: "/avatars/avatar-male-3.svg", bgClass: "bg-[#e0f2fe]" },
  { src: "/avatars/avatar-male-4.svg", bgClass: "bg-[#ffedd5]" },
];

const FEMALE_AVATARS: readonly AvatarSpec[] = [
  { src: "/avatars/avatar-female-1.svg", bgClass: "bg-[#ecfdf5]" },
  { src: "/avatars/avatar-female-2.svg", bgClass: "bg-[#fce7f3]" },
  { src: "/avatars/avatar-female-3.svg", bgClass: "bg-[#fef9c3]" },
  { src: "/avatars/avatar-female-4.svg", bgClass: "bg-[#f3e8ff]" },
];

const ALL_AVATARS: readonly AvatarSpec[] = [
  MALE_AVATARS[0],
  FEMALE_AVATARS[0],
  MALE_AVATARS[1],
  FEMALE_AVATARS[1],
  MALE_AVATARS[2],
  FEMALE_AVATARS[2],
  MALE_AVATARS[3],
  FEMALE_AVATARS[3],
];

const FEMALE_FIRST_NAMES = new Set([
  "mrs", "ms", "miss", "smt", "kumari", "aarti", "aditi", "aishwarya", "akanksha", "alka",
  "amita", "amrita", "ananya", "anita", "anjali", "ankita", "anu", "anushka", "aparajita",
  "archana", "arpita", "arti", "asha", "ashwini", "babita", "bharti", "bhavna", "bindu",
  "chitra", "deepa", "deepali", "deepika", "devi", "disha", "divya", "diya", "ekta", "fatima",
  "garima", "gauri", "gayatri", "geeta", "gita", "harsha", "hema", "indira", "indu", "isha",
  "ishita", "jaya", "jyoti", "kajal", "kalpana", "kamla", "kanchan", "kavita", "kavya",
  "khushi", "kirti", "komal", "kriti", "kritika", "kusum", "lakshmi", "lata", "laxmi",
  "madhu", "madhuri", "mala", "mamta", "manisha", "manju", "mansi", "maya", "meena",
  "meenakshi", "meera", "megha", "mona", "monika", "mridula", "muskan", "namita", "namrata",
  "nandini", "neelam", "neetu", "neha", "nidhi", "nikita", "nilam", "nirmala", "nisha",
  "nita", "pallavi", "parul", "payal", "pooja", "poonam", "pragya", "pratibha", "preeti",
  "prerna", "priti", "priya", "priyanka", "puja", "pushpa", "radha", "radhika", "ragini",
  "rajni", "rakhi", "rama", "rani", "ranjana", "rashmi", "rekha", "renu", "renuka", "richa",
  "riddhi", "ritu", "riya", "rohini", "roshni", "ruchi", "ruchika", "rupa", "rupali",
  "sadhana", "sakshi", "saloni", "sandhya", "sangeeta", "sangita", "sanjana", "santosh",
  "sapna", "sarika", "sarita", "saroj", "savita", "seema", "shabnam", "shailja", "shalini",
  "shanta", "sharda", "shashi", "sheetal", "shikha", "shilpa", "shivangi", "shivani",
  "shobha", "shraddha", "shreya", "shruti", "shubhangi", "shweta", "simran", "sita", "smita",
  "sneha", "snehal", "sonal", "sonali", "sonam", "sonia", "soniya", "sudha", "sujata",
  "suman", "sumitra", "sunaina", "sunanda", "sunita", "supriya", "surbhi", "sushma", "swati",
  "tanu", "tanuja", "tanvi", "tara", "trupti", "tulsi", "uma", "urmila", "usha", "vaishali",
  "vandana", "varsha", "vasudha", "veena", "vidya", "vijaya", "vimla", "vinita", "yamini",
  "zoya", "sarah", "emma", "olivia", "sophia", "emily", "maria", "anna", "lisa", "rachel",
]);

const MALE_FIRST_NAMES = new Set([
  "mr", "shri", "sri", "md", "mohd", "mohammad", "aakash", "aarav", "abhay", "abhijeet",
  "abhinav", "abhishek", "adarsh", "aditya", "ajay", "ajeet", "ajit", "akash", "akhil",
  "akhilesh", "akshay", "alok", "aman", "amar", "amit", "amitabh", "amol", "amrit", "anand",
  "anil", "anirudh", "ankit", "ankur", "ankush", "anoop", "ansh", "anshul", "anuj", "anup",
  "anupam", "anurag", "arjun", "arun", "arvind", "aryan", "ashish", "ashok", "ashutosh",
  "ashwani", "ashwin", "atul", "avinash", "ayush", "balaji", "balram", "bharat", "bhaskar",
  "bhavesh", "bhupendra", "brijesh", "chandan", "chandra", "chetan", "chirag", "darshan",
  "deepak", "dev", "devendra", "dhananjay", "dharmendra", "dhiraj", "dhruv", "dilip",
  "dinesh", "dipak", "diwakar", "gagan", "gajendra", "ganesh", "gaurav", "gautam", "girish",
  "gopal", "govind", "gulshan", "harish", "harsh", "harshad", "harshvardhan", "hemant",
  "himanshu", "hitesh", "imran", "inder", "irfan", "ishaan", "ishan", "jagdish", "jai",
  "jaideep", "jatin", "jay", "jayant", "jayesh", "jitendra", "kabir", "kailash", "kamal",
  "kamlesh", "kapil", "karan", "karthik", "kartik", "kaushal", "keshav", "ketan", "kishan",
  "kishore", "krishna", "kshitij", "kuldeep", "kumar", "kunal", "lakshman", "lalit", "lokesh",
  "madan", "madhav", "mahendra", "mahesh", "manav", "mangesh", "manish", "manoj", "mayank",
  "mayur", "mehul", "milind", "mithun", "mohan", "mohit", "mukesh", "mukul", "murali",
  "nadeem", "nagesh", "nandan", "narayan", "narendra", "naresh", "naveen", "navin", "neeraj",
  "nikhil", "nilesh", "niraj", "nishant", "nitin", "nitish", "om", "omkar", "omprakash",
  "pankaj", "parag", "paresh", "parth", "pavan", "pawan", "piyush", "pradeep", "pradip",
  "prafull", "prakash", "pramod", "pranav", "prasad", "prashant", "prateek", "pratik",
  "praveen", "pravin", "prem", "prince", "pulkit", "puneet", "punit", "pushkar", "raghav",
  "raghu", "rahul", "raj", "raja", "rajan", "rajat", "rajeev", "rajendra", "rajesh", "rajiv",
  "rajkumar", "raju", "rakesh", "ram", "raman", "ramesh", "ramkumar", "ranjan", "ranjeet",
  "ranjit", "ravi", "ravindra", "rishi", "ritesh", "rohan", "rohit", "ronak", "roshan",
  "rupak", "rupesh", "sachin", "sagar", "sahil", "saif", "sajid", "salman", "sameer",
  "samir", "sandeep", "sandip", "sanjay", "sanjeev", "sanjiv", "sanket", "sarthak",
  "satish", "satya", "satyam", "saurabh", "shahid", "shailendra", "shailesh", "shankar",
  "shantanu", "sharad", "shashank", "shekhar", "shiva", "shivam", "shreyas", "shrikant",
  "shubham", "shyam", "siddharth", "siddhesh", "sohan", "somesh", "sonu", "sourabh",
  "subhash", "subodh", "sudesh", "sudhanshu", "sudhir", "suhas", "sujal", "sujeet", "sujit",
  "sumit", "sunder", "sunil", "sunny", "suraj", "surendra", "suresh", "surya", "sushant",
  "sushil", "swapnil", "tanmay", "tarun", "tejas", "tushar", "uday", "umesh", "utkarsh",
  "vaibhav", "varun", "vasant", "ved", "venkat", "vicky", "vidit", "vijay", "vikas",
  "vikram", "vikrant", "vilas", "vinay", "vineet", "vinod", "vipin", "vipul", "virendra",
  "vishal", "vishnu", "vivek", "yash", "yashwant", "yogendra", "yogesh", "yuvraj", "zafar",
  "john", "david", "michael", "james", "robert", "alex", "daniel", "chris",
]);

/**
 * Deterministic 32-bit FNV-1a hash + avalanche mixer so sequential IDs and
 * alphabetical names distribute evenly in a pseudo-random order without SSR flicker.
 */
function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function resolveAvatar(name: string, seed?: string): AvatarSpec {
  const firstToken = name
    .trim()
    .split(/\s+/)[0]
    ?.replace(/[^a-zA-Z]/g, "")
    .toLowerCase();

  const digest = hashSeed(`${seed ?? ""}|${name.trim().toLowerCase()}`);

  if (firstToken && FEMALE_FIRST_NAMES.has(firstToken)) {
    return FEMALE_AVATARS[digest % FEMALE_AVATARS.length];
  }
  if (firstToken && MALE_FIRST_NAMES.has(firstToken)) {
    return MALE_AVATARS[digest % MALE_AVATARS.length];
  }
  return ALL_AVATARS[digest % ALL_AVATARS.length];
}

const SIZE_CLASSES = {
  xs: "h-7 w-7",
  sm: "h-8 w-8",
  md: "h-10 w-10",
  lg: "h-12 w-12",
} as const;

interface HumanAvatarProps {
  name: string;
  seed?: string;
  size?: keyof typeof SIZE_CLASSES;
  title?: string;
  className?: string;
}

/**
 * Renders a crisp Trazo crayon-style human portrait SVG assigned in a
 * deterministic pseudo-random order (with male/female matching for common names).
 */
export function HumanAvatar({
  name,
  seed,
  size = "md",
  title,
  className = "",
}: HumanAvatarProps) {
  const avatar = resolveAvatar(name, seed);

  return (
    <span
      title={title}
      aria-hidden="true"
      className={`inline-flex shrink-0 items-end justify-center overflow-hidden rounded-full ring-1 ring-black/8 ${SIZE_CLASSES[size]} ${avatar.bgClass} ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={avatar.src}
        alt=""
        loading="lazy"
        decoding="async"
        className="h-[94%] w-[94%] object-contain object-bottom"
      />
    </span>
  );
}
