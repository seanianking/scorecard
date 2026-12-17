import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireHeldContestant } from "@/lib/access";
import { eligibilityDate, toDateInput } from "@/lib/age";
import { consentStatus, consentText, PHOTO_JUDGING, PHOTO_JUDGING_TEXT, WAIVER } from "@/lib/consent";
import { photoUrl } from "@/lib/photos";
import { OPTIONAL } from "@/lib/sheet";
import { saveRegistration } from "@/app/actions/registration";
import { removeMyPhoto, uploadMyPhoto } from "@/app/actions/photos";
import PhotoUploader from "@/components/PhotoUploader";
import RegistrationForm from "@/components/compete/RegistrationForm";
import { Panel } from "@/components/ui";

export const metadata = { title: "Registration" };

export default async function RegisterPage({ params }) {
  const { id, cid } = await params;
  const { contestant, pageant } = await requireHeldContestant(id, cid);
  if (pageant.status !== "REGISTRATION") redirect(`/compete/${id}/${cid}`);

  const order = [{ sortOrder: "asc" }, { id: "asc" }];
  const [ageGroups, questions, answers, optionalEvents, entered, consents] = await Promise.all([
    db.ageGroup.findMany({ where: { pageantId: id }, orderBy: order }),
    db.question.findMany({ where: { pageantId: id }, orderBy: order }),
    db.answer.findMany({ where: { contestantId: contestant.id } }),
    db.event.findMany({
      where: { pageantId: id, kind: OPTIONAL },
      orderBy: order,
      select: { id: true, name: true, description: true, allAgeGroups: true, ageGroups: { select: { ageGroupId: true } } },
    }),
    db.contestantEvent.findMany({ where: { contestantId: contestant.id }, select: { eventId: true } }),
    db.consent.findMany({ where: { contestantId: contestant.id } }),
  ]);
  const answerMap = new Map(answers.map((a) => [a.questionId, a.value]));
  const hasPhoto = Boolean(contestant.photoKey);
  const status = consentStatus(consents, pageant, { hasPhoto });
  // Before the form is first saved, use the relation from an earlier answer (e.g. the photo upload).
  const relation = contestant.holderRelation ?? status.latest[PHOTO_JUDGING]?.relation ?? null;
  const name = contestant.displayName || "the contestant";

  return (
    <div className="grid gap-6">
      <Link href={`/compete/${id}`} className="inline-flex min-h-11 items-center text-sm text-plum-700 hover:underline">
        ← Your entries
      </Link>
      <Panel
        title={`Photo${pageant.requirePhoto ? "" : " (optional)"}`}
        description="Judges use this to make sure they're scoring the right person on stage and in interviews."
      >
        <PhotoUploader
          uploadAction={uploadMyPhoto.bind(null, id, contestant.id)}
          removeAction={removeMyPhoto.bind(null, id, contestant.id)}
          url={photoUrl(contestant)}
          name={contestant.displayName}
          hint="Use a recent, well-lit photo showing the contestant's face clearly, like a headshot. JPEG, PNG or WebP, up to 10 MB."
          consent={{
            text: PHOTO_JUDGING_TEXT,
            agreed: status.photoJudging === "agreed",
            askRelation: !contestant.holderRelation,
            relation: relation ?? "",
          }}
        />
      </Panel>
      <Panel
        title={contestant.registeredAt ? `Edit ${name}'s registration` : "Register a contestant"}
        description="You can come back and edit this until registration closes."
      >
        <RegistrationForm
          action={saveRegistration.bind(null, id, contestant.id)}
          contestant={{
            displayName: contestant.displayName,
            dateOfBirthInput: toDateInput(contestant.dateOfBirth),
            ageGroupId: contestant.ageGroupId,
            registeredAt: contestant.registeredAt,
            holderRelation: relation,
            eventIds: entered.map((e) => e.eventId),
          }}
          optionalEvents={optionalEvents.map((e) => ({
            id: e.id,
            name: e.name,
            description: e.description,
            allAgeGroups: e.allAgeGroups,
            ageGroupIds: e.ageGroups.map((l) => l.ageGroupId),
          }))}
          ageGroups={ageGroups.map(({ id, name, minAge, maxAge }) => ({ id, name, minAge, maxAge }))}
          questions={questions.map((q) => ({
            id: q.id,
            prompt: q.prompt,
            type: q.type,
            required: q.required,
            answer: answerMap.get(q.id) ?? "",
          }))}
          asOf={eligibilityDate(pageant).toISOString()}
          today={new Date().toISOString()}
          photoMissing={pageant.requirePhoto && !hasPhoto}
          consent={{
            waiverText: consentText(WAIVER, pageant),
            waiver: status.waiver,
            photoJudging: status.photoJudging,
            photoPublicity: status.photoPublicity,
            publicity: status.photoPublicity === "agreed" ? true : status.photoPublicity === "declined" ? false : null,
            photoNeeded: hasPhoto || pageant.requirePhoto,
          }}
        />
      </Panel>
    </div>
  );
}
