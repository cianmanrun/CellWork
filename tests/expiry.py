"""No wallet, RPC traffic or submissions. Challenge every condition for replacement."""
import sys
sys.path.insert(0,"chain")
from rotation import reconcile_expiry

def verify(**changes):
    answers=dict(getEpochInfo={"blockHeight":134,"absoluteSlot":200},
        getSignatureStatuses={"context":{"slot":202},"value":[None]},
        getAccountInfo={"context":{"slot":204},"value":None},
        getSignaturesForAddress=[])
    answers.update(changes)
    def ask(method,*args):
        if method in ("getAccountInfo","getSignaturesForAddress"):
            assert args[-1]["minContextSlot"]==200 and args[-1]["commitment"]=="finalized"
        return answers[method]
    return reconcile_expiry(ask,"signature","state",101)
assert verify()
assert not verify(getEpochInfo={"blockHeight":133,"absoluteSlot":200})
for patch in (dict(getSignatureStatuses={"context":{"slot":199},"value":[None]}),
              dict(getSignatureStatuses={"context":{"slot":201},"value":[{"err":None}]}),
              dict(getAccountInfo={"context":{"slot":203},"value":{"owner":"program"}}),
              dict(getAccountInfo={"context":{"slot":199},"value":None}),
              dict(getSignaturesForAddress=[{"signature":"receipt"}])):
    try:verify(**patch)
    except ValueError:pass
    else:raise AssertionError("unsafe replacement")
print("Expiry checks passed. Rejected stale nodes, landed signatures, state and history.")
