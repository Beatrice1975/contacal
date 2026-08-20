(function(){
  const ACTIVITY_FACTORS={sedentary:1.2,light:1.375,active:1.55,very:1.725};

  function ageOnDate(birthDate, date=new Date()){
    if(!birthDate) return null;
    const b=new Date(birthDate+'T00:00:00');
    let age=date.getFullYear()-b.getFullYear();
    const m=date.getMonth()-b.getMonth();
    if(m<0 || (m===0 && date.getDate()<b.getDate())) age--;
    return age;
  }

  function bmrMifflin(profile, weightKg){
    const age=ageOnDate(profile.birthDate);
    const h=Number(profile.heightCm), w=Number(weightKg);
    if(!age || !h || !w || !profile.sex) return null;
    const base=10*w+6.25*h-5*age;
    return profile.sex==='female' ? base-161 : base+5;
  }

  function tdee(profile, weightKg){
    const b=bmrMifflin(profile,weightKg);
    if(!b) return null;
    return b*(ACTIVITY_FACTORS[profile.activityLevel] || 1.2);
  }

  function targetCalories(profile, weightKg){
    if(profile.manualCalories && Number(profile.manualCalories)>0) return Number(profile.manualCalories);
    const t=tdee(profile,weightKg); if(!t) return null;
    if(profile.goal==='loss') return t*0.85;
    if(profile.goal==='gain') return t*1.10;
    return t;
  }

  function macroTargets(profile, weightKg){
    const kcal=targetCalories(profile,weightKg);
    if(!kcal || !weightKg) return null;
    const carbPct=Number(profile.carbPercent || 15);
    const carbsG=kcal*(carbPct/100)/4;
    const proteinG=profile.manualProteinG && Number(profile.manualProteinG)>0 ? Number(profile.manualProteinG) : Number(weightKg)*1.6;
    const proteinKcal=proteinG*4;
    const carbKcal=carbsG*4;
    const fatG=Math.max(0,(kcal-proteinKcal-carbKcal)/9);
    return {kcal,carbPct,carbsG,proteinG,fatG};
  }

  function bmi(weightKg,heightCm){ if(!weightKg||!heightCm)return null; const m=heightCm/100; return weightKg/(m*m); }
  function waistHeightRatio(waistCm,heightCm){ if(!waistCm||!heightCm)return null; return waistCm/heightCm; }
  function netCarbs(nutrients){ return Math.max(0,Number(nutrients.carbs_g||0)-Number(nutrients.fiber_g||0)); }

  function foodColor(food){
    const gi=Number(food.gi);
    const f=food.flags||{};
    if(f.ultraProcessed || (Number.isFinite(gi) && gi>=51)) return 'red';
    if((Number.isFinite(gi)&&gi>=35&&gi<=50) || f.highSaltSmallPortion || f.sugaryFruit || f.processedOmega6Oil || (f.sweetenerPolyol && !f.preferredSweetener)) return 'orange';
    return 'green';
  }

  function rmrHarrisBenedict(profile,weightKg){
    const age=ageOnDate(profile.birthDate),h=Number(profile.heightCm),w=Number(weightKg);
    if(age==null || !h || !w || !profile.sex) return null;
    return profile.sex==='female'
      ? 655.0955 + 1.8496*h + 9.5634*w - 4.6756*age
      : 66.4730 + 5.0033*h + 13.7516*w - 6.7550*age;
  }

  function correctedMet(profile,weightKg,standardMet){
    const rmr=rmrHarrisBenedict(profile,weightKg),w=Number(weightKg);
    if(!rmr || !w || !standardMet) return null;
    const rmrMlKgMin=((rmr/1440)/5)/w*1000;
    return Number(standardMet)*(3.5/rmrMlKgMin);
  }

  function activityCalories(profile,weightKg,met,minutes){
    const rmr=rmrHarrisBenedict(profile,weightKg),corr=correctedMet(profile,weightKg,met);
    if(!rmr || !corr || !minutes) return {resting:null,total:null,active:null,correctedMet:null};
    const resting=(rmr/1440)*minutes;
    const total=(corr*3.5*Number(weightKg)/200)*minutes;
    return {resting,total,active:Math.max(0,total-resting),correctedMet:corr};
  }

  window.ContacalCalc={ACTIVITY_FACTORS,ageOnDate,bmrMifflin,tdee,targetCalories,macroTargets,bmi,waistHeightRatio,netCarbs,foodColor,rmrHarrisBenedict,correctedMet,activityCalories};
})();
